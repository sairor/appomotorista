// ARQUIVO: app.js
// ====================================================== 
// APP.JS - LÓGICA DO DIREÇÃO CERTA PWA (Refatorado)
// ====================================================== 

const formatDateForButton = (dateString) => {
    if (!dateString) return "--/--/----";
    const [year, month, day] = dateString.split('-');
    return `${day}/${month}/${year}`;
};

const formatDateToDDMMYY = (dateString) => {
    if (!dateString) return "--/--/----";
    const date = new Date(dateString + 'T00:00:00');
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = String(date.getFullYear());
    return `${day}/${month}/${year}`;
};

document.addEventListener('DOMContentLoaded', () => {
    // Apply saved theme
    const savedTheme = localStorage.getItem('theme') || 'dark';
    document.documentElement.setAttribute('data-theme', savedTheme);

    // Define a marca d'água dinamicamente
    const watermarkElement = document.getElementById('watermark');
    if (watermarkElement && typeof APP_VERSION !== 'undefined') {
        watermarkElement.textContent = `alpha ${APP_VERSION}`;
    }

    // Inicializa Firebase Auth e Firestore
    const auth = firebase.auth();
    const db = firebase.firestore();

    // --- Elementos Globais ---
    const authContainer = document.getElementById('auth-container');
    const appContent = document.getElementById('app-content');
    const googleLoginBtn = document.getElementById('google-login-btn');
    const pageContent = document.getElementById('page-content');
    const headerTitle = document.getElementById('header-title');
    const navButtons = document.querySelectorAll('.nav-button');
    const notification = document.getElementById('notification');

    let globalKeypadModal = document.getElementById('keypad-modal');

    
    // --- Templates ---
    const tDiario = document.getElementById('template-diario');

    // --- Estado do Aplicativo ---
    const state = {
        userUid: null,
        currentDate: new Date().toISOString().split('T')[0],
        entries: {},
        despesasFixas: [],
        paidExpenses: {},
        settings: {
            goal: 3000, 
            workingDays: 22, 
            pricePerKm: 3.5, 
            fuelEfficiency: 10, 
            fuelPrice: 5.5 
        },
        currentPage: 'diario',
        db: db,
        chartInstances: {
            weekdayChart: null,
            expensePieChart: null,
            earningsChart: null
        },
        currentActionExpenseId: null,
        activeSwipeItem: null // Armazena o item que está "aberto"
    };

    // --- Firebase Auth State Listener ---
    // Trata o resultado do redirecionamento do login
    auth.onAuthStateChanged(async user => { // Adicionado 'async' aqui
        // Adicionado para forçar o logout a cada 8h.
        const logoutMessage = sessionStorage.getItem('logoutMessage');
        if (logoutMessage && typeof showNotification === 'function') {
            showNotification(logoutMessage, 'info');
            sessionStorage.removeItem('logoutMessage');
        }

        if (user) {
            const loginTimestamp = localStorage.getItem('loginTimestamp');
            const eightHoursInMillis = 8 * 60 * 60 * 1000;
            const now = new Date().getTime();

            if (loginTimestamp && (now - loginTimestamp > eightHoursInMillis)) {
                await auth.signOut();
                sessionStorage.setItem('logoutMessage', 'Sua sessão de 8 horas expirou. Faça login novamente.');
                return;
            }

            if (!loginTimestamp) {
                localStorage.setItem('loginTimestamp', now);
            }
            // Fim da lógica de logout.

            state.userUid = user.uid;
            authContainer.style.display = 'none';
            appContent.style.display = 'block';
            await loadData(); // Aguarda o carregamento dos dados
            init(); // Inicia a aplicação principal APÓS o carregamento
        } else {
            // O usuário está desconectado, limpa o timestamp.
            localStorage.removeItem('loginTimestamp');
            
            state.userUid = null;
            authContainer.style.display = 'flex';
            appContent.style.display = 'none';
            state.entries = {};
            state.despesasFixas = [];
            state.paidExpenses = {};

            const openHomeManualFromAuthBtn = document.getElementById('open-home-manual-from-auth');
            const manualContentSection = document.getElementById('manual-content-section');
            if (openHomeManualFromAuthBtn && manualContentSection) {
                openHomeManualFromAuthBtn.addEventListener('click', () => {
                    if (manualContentSection.style.display === 'none') {
                        manualContentSection.style.display = 'block';
                        openHomeManualFromAuthBtn.textContent = 'Fechar Manual'; // Optional: change button text
                    } else {
                        manualContentSection.style.display = 'none';
                        openHomeManualFromAuthBtn.textContent = 'Manual Simplificado'; // Optional: change button text
                    }
                });
            }
        }
    });

    // --- Google Login Button Listener ---
    if (googleLoginBtn) {
        googleLoginBtn.addEventListener('click', async () => {
            const provider = new firebase.auth.GoogleAuthProvider();
            try {
                await auth.signInWithPopup(provider);
            } catch (error) {
                console.error("Erro ao iniciar o login com Google via popup:", error);
                showNotification("Erro ao iniciar o login com Google.", "error");
            }
        });
    }

    // --- Templates ---
    const tCadastro = document.getElementById('template-cadastro');
    const tRelatorios = document.getElementById('template-relatorios');
    
        // --- Modal do Teclado ---
    
        let keypad = {};
    
    
    
        // --- (NOVO) Modal de Informação ---
    
        let infoModal = {};
    
    
    
        // --- (NOVO) Modal de Ações (Action Sheet) ---
    
        let actionSheet = {}; // Declarado aqui, preenchido no init()
    
    
    

    
    
    
    
    
        // --- Conteúdo de Informação para Modais ---
    
        const INFO_CONTENT_META_DIARIA = `
        <h3>Meta Diária</h3>
        <p>A Meta Diária representa o faturamento bruto que você precisa alcançar em cada dia de trabalho para atingir sua meta de lucro líquido mensal, após cobrir todas as suas despesas fixas.</p>
        <p><strong>Fórmula:</strong></p>
        <div class="formula">
            <code class="code-block">(Meta Líquida Mensal + Total Despesas Fixas) / Dias de Trabalho no Mês</code>
        </div>
        <p>Esta meta é o seu alvo de faturamento diário para garantir que, ao final do mês, você atinja o lucro desejado.</p>
    `;
    const INFO_CONTENT_KM_ESTIMADO_META = `
        <h3>KM Estimado para Meta</h3>
        <p>O KM Estimado para Meta indica quantos quilômetros você precisa rodar no dia para atingir sua Meta de Ganhos Líquidos diária, considerando suas despesas fixas diárias, uma despesa fixa de alimentação e o lucro líquido por KM.</p>
        <p><strong>Fórmula Simplificada:</strong></p>
        <div class="formula">
            <code class="code-block">(Meta Líquida Diária + Despesa Fixa Alimentação + Despesas Fixas Diárias) / Lucro Líquido por KM</code>
        </div>
        <p>Este valor ajuda a planejar a quantidade de trabalho necessária para alcançar o objetivo financeiro do dia.</p>
    `;
    const INFO_CONTENT_PONTO_EQUILIBRIO = `
        <h3>Ponto de Equilíbrio</h3>
        <p>O Ponto de Equilíbrio indica quantos dias de trabalho são necessários para que o lucro líquido médio diário cubra todas as despesas fixas do período selecionado.</p>
        <p><strong>Fórmula:</strong></p>
        <div class="formula">
            <code class="code-block">Despesas Fixas Totais do Período / Lucro Líquido Diário Médio</code>
        </div>
        <p>Um valor menor é geralmente mais desejável, pois significa que você atinge o ponto de equilíbrio mais rapidamente.</p>
    `;

    const INFO_CONTENT_SALDO_DIA = `
        <h3>Saldo do Dia</h3>
        <p>Representa a diferença entre o total de receitas e o total de despesas variáveis do dia.</p>
        <p><strong>Fórmula:</strong></p>
        <div class="formula">
            <code class="code-block">Total de Ganhos - Total de Despesas Variáveis</code>
        </div>
    `;

    const INFO_CONTENT_RECEITA_DIA = `
        <h3>Receita do Dia</h3>
        <p>É a soma de todos os ganhos brutos registrados para o dia atual.</p>
    `;

    const INFO_CONTENT_DESPESA_DIA = `
        <h3>Despesa do Dia</h3>
        <p>É a soma de todas as despesas variáveis (combustível, alimentação, pedágio, etc.) registradas para o dia atual.</p>
    `;

    const INFO_CONTENT_KM_DIA = `
        <h3>KM Rodados no Dia</h3>
        <p>Representa a distância total percorrida no dia, calculada como a diferença entre o KM Final e o KM Inicial.</p>
        <p><strong>Fórmula:</strong></p>
        <div class="formula">
            <code class="code-block">KM Final - KM Inicial</code>
        </div>
    `;

    const INFO_CONTENT_FATURAMENTO_TOTAL = `
        <h3>Faturamento Total</h3>
        <p>Soma de todos os ganhos brutos (receitas) acumulados no período selecionado.</p>
    `;

    const INFO_CONTENT_CUSTO_TOTAL = `
        <h3>Custo Total (Variáveis + Fixas)</h3>
        <p>Soma de todas as despesas, incluindo as variáveis (diárias como combustível, alimentação) e as fixas (aluguel, seguro, etc.) aplicadas ao período selecionado.</p>
    `;

    const INFO_CONTENT_SALDO_CUSTOS_VARIAVEIS = `
        <h3>Saldo após Custos Variáveis</h3>
        <p>O valor que resta do faturamento total após subtrair apenas os custos variáveis do período.</p>
        <p><strong>Fórmula:</strong></p>
        <div class="formula">
            <code class="code-block">Faturamento Total - Despesas Variáveis</code>
        </div>
    `;

    const INFO_CONTENT_RESULTADO_LIQUIDO = `
        <h3>Resultado Líquido (Lucro/Prejuízo)</h3>
        <p>O resultado final do período, mostrando o lucro ou prejuízo após a dedução de todos os custos (variáveis e fixos) do faturamento total.</p>
        <p><strong>Fórmula:</strong></p>
        <div class="formula">
            <code class="code-block">Faturamento Total - Custo Total</code>
        </div>
    `;

    const INFO_CONTENT_TOTAL_KM_RODADOS = `
        <h3>Total KM Rodados</h3>
        <p>A soma de todos os quilômetros rodados registrados nos dias trabalhados dentro do período selecionado.</p>
    `;

    const INFO_CONTENT_CUSTO_POR_KM = `
        <h3>Custo por KM</h3>
        <p>O custo médio por quilômetro rodado, considerando todas as despesas (variáveis e fixas) do período.</p>
        <p><strong>Fórmula:</strong></p>
        <div class="formula">
            <code class="code-block">Custo Total / Total KM Rodados</code>
        </div>
    `;

    const INFO_CONTENT_LUCRO_POR_KM = `
        <h3>Lucro por KM</h3>
        <p>O lucro líquido médio gerado por cada quilômetro rodado no período.</p>
        <p><strong>Fórmula:</strong></p>
        <div class="formula">
            <code class="code-block">Resultado Líquido / Total KM Rodados</code>
        </div>
    `;

    const INFO_CONTENT_RECEITA_POR_KM = `
        <h3>Receita por KM</h3>
        <p>O faturamento bruto médio gerado por cada quilômetro rodado, desconsiderando os custos fixos.</p>
        <p><strong>Fórmula:</strong></p>
        <div class="formula">
            <code class="code-block">(Faturamento Total - Custos Variáveis) / Total KM Rodados</code>
        </div>
    `;

    const INFO_CONTENT_LUCRO_POR_HORA = `
        <h3>Lucro por Hora</h3>
        <p>O ganho líquido médio por cada hora trabalhada no período.</p>
        <p><strong>Fórmula:</strong></p>
        <div class="formula">
            <code class="code-block">Resultado Líquido / Total de Horas Trabalhadas</code>
        </div>
    `;

    const INFO_CONTENT_RECEITA_POR_HORA = `
        <h3>Receita por Hora</h3>
        <p>O faturamento bruto médio por cada hora trabalhada no período, sem descontar custos fixos.</p>
        <p><strong>Fórmula:</strong></p>
        <div class="formula">
            <code class="code-block">(Faturamento Total - Custos Variáveis) / Total de Horas Trabalhadas</code>
        </div>
    `;

    const INFO_CONTENT_RECEITA_DIARIA_MEDIA = `
        <h3>Receita Diária Média</h3>
        <p>A média do faturamento bruto por dia trabalhado no período selecionado.</p>
        <p><strong>Fórmula:</strong></p>
        <div class="formula">
            <code class="code-block">Faturamento Total / Dias Trabalhados</code>
        </div>
    `;

    const INFO_CONTENT_LUCRO_DIARIO_MEDIO = `
        <h3>Lucro Diário Médio</h3>
        <p>A média do lucro líquido por dia trabalhado no período selecionado.</p>
        <p><strong>Fórmula:</strong></p>
        <div class="formula">
            <code class="code-block">Resultado Líquido / Dias Trabalhados</code>
        </div>
    `;

    const INFO_CONTENT_TAXA_COMBUSTIVEL = `
        <h3>Taxa de Combustível</h3>
        <p>Representa a porcentagem do faturamento total que foi gasta com combustível no período.</p>
        <p><strong>Fórmula:</strong></p>
        <div class="formula">
            <code class="code-block">(Despesa com Combustível / Faturamento Total) * 100</code>
        </div>
    `;

    // --- Mapeamento de Títulos ---
    const pageTitles = {
        'diario': 'Registro Diário',
        'cadastro': 'Despesas',
        'relatorios': 'Relatórios'
    };

    // ====================================================== 
    // 1. INICIALIZAÇÃO
    // ====================================================== 

    function initializeModals() {
        const modals = document.querySelectorAll('.keypad-overlay');
        modals.forEach(modal => {
            modal.style.display = '';
        });
    }

    function init() {
        initializeModals();
        keypad = {
            modal: globalKeypadModal,
            display: document.getElementById('keypad-display'),
            btnConfirm: document.getElementById('keypad-confirm'),
            btnCancel: document.getElementById('keypad-cancel'),
            grid: document.querySelector('.keypad-grid'),
            decimalBtn: document.getElementById('keypad-decimal'),
            currentValue: "0",
            targetInput: null,
            isMetric: false,
            isTime: false,
            isSumMode: false,
            sumValues: [],
            originalValue: 0,
            saveCallback: null
        };

        infoModal = {
            modal: document.getElementById('info-modal'),
            title: document.getElementById('info-modal-title'),
            content: document.getElementById('info-modal-content'),
            closeBtn: document.getElementById('info-modal-close')
        };

        actionSheet = {
            modal: document.getElementById('action-sheet-modal'),
            backdrop: document.getElementById('action-sheet-backdrop'),
            btnEdit: document.getElementById('action-sheet-edit'),
            btnDelete: document.getElementById('action-sheet-delete'),
            btnCancel: document.getElementById('action-sheet-cancel'),
            formElements: null
        };

        homeManualModal = {
            modal: document.getElementById('home-manual-modal'),
            closeBtn: document.getElementById('home-manual-close')
        };

        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('sw.js')
                .then(reg => {
                    reg.addEventListener('updatefound', () => {
                        const newWorker = reg.installing;
                        newWorker.addEventListener('statechange', () => {
                            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                                const updateModal = document.getElementById('update-modal');
                                const reloadButton = document.getElementById('update-reload-button');
                                
                                if (updateModal && reloadButton) {
                                    reloadButton.onclick = () => {
                                        newWorker.postMessage({ action: 'skipWaiting' });
                                        // Adicionado um pequeno atraso para dar tempo ao SW para assumir o controle
                                        setTimeout(() => {
                                            window.location.reload();
                                        }, 100);
                                    };
                                    updateModal.style.display = 'flex';
                                }
                            }
                        });
                    });
                })
                .catch(err => console.error('Erro ao registrar Service Worker:', err));
        }

        navButtons.forEach(button => {
            button.addEventListener('click', () => {
                navigate(button.dataset.page);
            });
        });
        
        setupKeypadListeners();
        setupActionSheetListeners();
        
        const btnSettings = document.getElementById('btn-settings');
        if (btnSettings) {
            btnSettings.addEventListener('click', openSettingsModal);
        }

        const btnHomeManual = document.getElementById('btn-home-manual');
        if (btnHomeManual) {
            btnHomeManual.addEventListener('click', openHomeManualModal);
        }

        navigate(state.currentPage, true);
    }



    // ====================================================== 
    // 2. NAVEGAÇÃO
    // ====================================================== 

    async function navigate(pageId, isInitialLoad = false) {
        closeActiveSwipeItem();
        state.currentPage = pageId;
        
        let template;
        if (pageId === 'diario') template = tDiario.content.cloneNode(true);
        else if (pageId === 'cadastro') template = tCadastro.content.cloneNode(true);
        else if (pageId === 'relatorios') template = tRelatorios.content.cloneNode(true);
        
        pageContent.innerHTML = ''; 
        pageContent.appendChild(template);
        
        headerTitle.textContent = pageTitles[pageId];
        
        const dateSelector = document.querySelector('.date-selector');
        if (dateSelector) dateSelector.style.display = (pageId === 'diario') ? 'block' : 'none';
        
        updateNavButtons(pageId);
        
        if (pageId === 'diario') {
            const datePickerBtn = document.getElementById('date-picker-btn');
            const dateDisplay = document.getElementById('date-display');
            const datePickerInput = document.getElementById('date-picker-rolldate');

            const formatDateForDisplay = (dateString) => {
                if (!dateString) return 'Carregando...';
                const date = new Date(dateString + 'T00:00:00'); // Adiciona T00:00:00 para evitar problemas de fuso horário

                const options = {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                    year: 'numeric'
                };
                let formattedDate = new Intl.DateTimeFormat('pt-BR', options).format(date);

                return formattedDate;
            };

            dateDisplay.textContent = formatDateForDisplay(state.currentDate);
            datePickerInput.value = state.currentDate;

            datePickerBtn.addEventListener('click', () => {
                try { datePickerInput.showPicker(); } catch (error) { datePickerInput.click(); }
            });

            datePickerInput.addEventListener('change', () => {
                state.currentDate = datePickerInput.value;
                dateDisplay.textContent = formatDateForDisplay(datePickerInput.value);
                renderDiario();
            });

            await renderDiario();
        } else if (pageId === 'cadastro') await renderDespesasFixas(); 
        else if (pageId === 'relatorios') renderRelatorios();

        setupCollapsibles();

        if (!isInitialLoad) {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    }
    
    function updateNavButtons(activePage) {
        navButtons.forEach(button => {
            button.classList.remove('active');
            if (button.dataset.page === activePage) {
                button.classList.add('active');
            }
        });
    }

    // ====================================================== 
    // 3. PERSISTÊNCIA DE DADOS (Firestore)
    // ====================================================== 
    async function saveData() {
        if (!state.userUid) { return; }
        try {
            const userData = {
                entries: state.entries,
                settings: state.settings,
                paidExpenses: state.paidExpenses
            };
            await state.db.collection('users').doc(state.userUid).set(userData);
        } catch (error) {
            console.error("Erro ao salvar dados no Firestore:", error);
            showNotification("Erro ao salvar dados.", "error");
        }
    }

    async function saveFixedExpenses() {
        if (!state.userUid) { return; }
        try {
            const fixedExpensesRef = state.db.collection('users').doc(state.userUid).collection('despesasFixas');
            const existingDocs = await fixedExpensesRef.get();
            const existingIds = new Set(existingDocs.docs.map(doc => doc.id));
            const currentIds = new Set();

            for (const desp of state.despesasFixas) {
                let docRef;
                if (desp.id) {
                    docRef = fixedExpensesRef.doc(desp.id);
                    await docRef.set(desp, { merge: true });
                    currentIds.add(desp.id);
                } else {
                    const newDocRef = await fixedExpensesRef.add(desp);
                    desp.id = newDocRef.id; 
                    currentIds.add(desp.id);
                }
            }
            for (const id of existingIds) {
                if (!currentIds.has(id)) {
                    await fixedExpensesRef.doc(id).delete();
                }
            }
        } catch (error) {
            console.error("Erro ao salvar despesas fixas no Firestore:", error);
            showNotification("Erro ao salvar despesas fixas.", "error");
        }
    }

    async function loadData() {
        if (!state.userUid) { return; }
        try {
            const doc = await state.db.collection('users').doc(state.userUid).get();
            if (doc.exists) {
                const userData = doc.data();
                state.entries = userData.entries || {};
                state.paidExpenses = userData.paidExpenses || {};
                if (userData.settings) {
                    state.settings = { ...state.settings, ...userData.settings };
                }
            } else {
                await saveData(); 
            }
            await loadFixedExpenses(); 
                    } catch (error) {
                        console.error("Erro ao carregar dados do Firestore:", error);
                        showNotification("Erro ao carregar dados.", "error");
                    }
                }
                
                async function loadFixedExpenses() {        if (!state.userUid) { return; }
        try {
            const querySnapshot = await state.db.collection('users').doc(state.userUid).collection('despesasFixas').get();
            state.despesasFixas = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (error) {
            console.error("Erro ao carregar despesas fixas do Firestore:", error);
            showNotification("Erro ao carregar despesas fixas.", "error");
        }
    }

    function getDayEntry(dateString) {
        if (!state.entries[dateString]) {
            state.entries[dateString] = {
                kmInicial: 0, kmFinal: 0, horaInicial: "00:00", horaFinal: "00:00",
                ganhosUber: 0, ganhos99: 0, ganhosIndriver: 0, ganhosLigacoop: 0, ganhosOutros: 0, ganhosTaxi: 0,
                gasolina: 0, gnv: 0, eletroposto: 0, alimentacao: 0, pedagio: 0, manutencao: 0,
                despesasFixasAplicadas: [] 
            };
        }
        return state.entries[dateString];
    }
    
    // ====================================================== 
    // 4. LÓGICA DA ABA "DIÁRIO" 
    // ====================================================== 
    async function renderDiario() {
        const settings = state.settings;
        const workingDays = settings.workingDays || 21; 
        const netGoal = (settings.goal || 0); // Meta líquida mensal
        let totalMonthlyFixedExpenses = 0;
        const today = new Date(state.currentDate + 'T00:00:00');
        const currentMonth = today.getMonth();
        const currentYear = today.getFullYear();

        state.despesasFixas.forEach(desp => {
            const startDate = new Date(desp.dataInicio + 'T00:00:00');
            if (desp.tipo === 'recorrente') {
                const startYear = startDate.getFullYear();
                const startMonth = startDate.getMonth();
                // Check if the expense is active for the current month
                if (startYear < currentYear || (startYear === currentYear && startMonth <= currentMonth)) {
                    totalMonthlyFixedExpenses += desp.valor;
                }
            }
            else if (desp.tipo === 'parcelada') {
                for (let i = 0; i < desp.parcelas; i++) {
                    const installmentDate = new Date(startDate);
                    installmentDate.setMonth(startDate.getMonth() + i);
                    if (installmentDate.getMonth() === currentMonth && installmentDate.getFullYear() === currentYear) {
                        totalMonthlyFixedExpenses += desp.valor;
                        break; 
                    }
                }
            }
        });

        // Nova lógica de cálculo da meta diária
        const grossGoalMonthly = netGoal + totalMonthlyFixedExpenses;
        const grossGoal = workingDays > 0 ? grossGoalMonthly / workingDays : 0;

        const valMetaDiaria = document.getElementById('val-metaDiaria');
        if(valMetaDiaria) {
            valMetaDiaria.textContent = formatCurrency(grossGoal);
            valMetaDiaria.classList.toggle('danger', grossGoal <= 0);
            valMetaDiaria.classList.toggle('success', grossGoal > 0);
        }

        // Manter cálculos para KM Estimado, mas usando as variáveis já calculadas
        const dailyFixedExpenses = totalMonthlyFixedExpenses / workingDays;
        const dailyNetGoal = netGoal / workingDays;
        const fuelEfficiency = settings.fuelEfficiency || 1; 
        const fuelCostPerKm = (settings.fuelPrice || 0) / fuelEfficiency;
        const pricePerKm = settings.pricePerKm || 0;

        const fixedFoodExpense = 25; 
        let estimatedKmForGoal = 0;
        const netProfitPerKm = pricePerKm - fuelCostPerKm;
        if (netProfitPerKm > 0) {
            estimatedKmForGoal = (dailyNetGoal + fixedFoodExpense + dailyFixedExpenses) / netProfitPerKm;
        }
        const valKmEstimadoMeta = document.getElementById('val-kmEstimadoMeta');
        if (valKmEstimadoMeta) {
            valKmEstimadoMeta.textContent = `${estimatedKmForGoal.toFixed(0)} km`;
            valKmEstimadoMeta.classList.toggle('danger', estimatedKmForGoal <= 0 && netProfitPerKm > 0);
            valKmEstimadoMeta.classList.toggle('info', !(estimatedKmForGoal <= 0 && netProfitPerKm > 0));
        }

        const entry = getDayEntry(state.currentDate);
        
        // --- INÍCIO DA MUDANÇA ---
        const fields = [
            { btn: 'btn-kmInicial', val: 'val-kmInicial', key: 'kmInicial', type: 'metric' },
            { btn: 'btn-kmFinal', val: 'val-kmFinal', key: 'kmFinal', type: 'metric' },
            { btn: 'btn-horaInicial', val: 'val-horaInicial', key: 'horaInicial', type: 'time' },
            { btn: 'btn-horaFinal', val: 'val-horaFinal', key: 'horaFinal', type: 'time' },
            // Adicionado allowSum: true para ganhos
            { btn: 'btn-ganhosUber', val: 'val-ganhosUber', key: 'ganhosUber', type: 'currency', allowSum: true },
            { btn: 'btn-ganhosTaxi', val: 'val-ganhosTaxi', key: 'ganhosTaxi', type: 'currency', allowSum: true },
            { btn: 'btn-ganhos99', val: 'val-ganhos99', key: 'ganhos99', type: 'currency', allowSum: true },
            { btn: 'btn-ganhosIndriver', val: 'val-ganhosIndriver', key: 'ganhosIndriver', type: 'currency', allowSum: true },
            { btn: 'btn-ganhosLigacoop', val: 'val-ganhosLigacoop', key: 'ganhosLigacoop', type: 'currency', allowSum: true },
            { btn: 'btn-ganhosOutros', val: 'val-ganhosOutros', key: 'ganhosOutros', type: 'currency', allowSum: true },
            // Adicionado allowSum: true para despesas
            { btn: 'btn-gasolina', val: 'val-gasolina', key: 'gasolina', type: 'currency', allowSum: true },
            { btn: 'btn-gnv', val: 'val-gnv', key: 'gnv', type: 'currency', allowSum: true },
            { btn: 'btn-eletroposto', val: 'val-eletroposto', key: 'eletroposto', type: 'currency', allowSum: true },
            { btn: 'btn-alimentacao', val: 'val-alimentacao', key: 'alimentacao', type: 'currency', allowSum: true },
            { btn: 'btn-pedagio', val: 'val-pedagio', key: 'pedagio', type: 'currency', allowSum: true },
            { btn: 'btn-manutencao', val: 'val-manutencao', key: 'manutencao', type: 'currency', allowSum: true },
        ];
        
        fields.forEach(field => {
            const btn = document.getElementById(field.btn);
            const valEl = document.getElementById(field.val);
            if (btn && valEl) {
                const currentValue = entry[field.key];
                valEl.textContent = field.type === 'currency' ? formatCurrency(currentValue) : currentValue;
                
                // Listener único simplificado
                btn.addEventListener('click', (e) => {
                    openKeypad(currentValue, 
                        field.type === 'metric', 
                        field.type === 'time',
                                                async (newValue) => { 
                                                    let finalValue = newValue;
                                                    entry[field.key] = finalValue; // This should update the entry object
                            await saveData(); // This saves state.entries to Firestore
                            valEl.textContent = field.type === 'currency' ? formatCurrency(finalValue) : finalValue;
                            renderDailyHero(entry); // This re-renders the hero section
                            renderWeekSummary(); // This re-renders the week summary
                            showNotification(`${valEl.previousElementSibling?.textContent || 'Valor'} salvo!`, 'success');
                            renderDiario(); // Re-render the entire diario page to update closures
                        }
                    );
                });
                // Remove o botão add-btn se ele ainda existir no cache do DOM
                const addBtn = btn.querySelector('.add-btn');
                if (addBtn) {
                    addBtn.remove();
                }
            }
        });
        // --- FIM DA MUDANÇA ---
        
        const btnMetaDiaria = document.getElementById('btn-metaDiaria');
        if (btnMetaDiaria) {
            btnMetaDiaria.addEventListener('click', () => openInfoModal('Meta Diária', INFO_CONTENT_META_DIARIA));
        }
        const btnKmEstimadoMeta = document.getElementById('btn-kmEstimadoMeta');
        if (btnKmEstimadoMeta) {
            btnKmEstimadoMeta.addEventListener('click', () => openInfoModal('KM Estimado p/ Meta', INFO_CONTENT_KM_ESTIMADO_META));
        }

        const btnHeroSaldoDia = document.getElementById('btn-heroSaldoDia');
        if (btnHeroSaldoDia) {
            btnHeroSaldoDia.addEventListener('click', () => openInfoModal('Saldo do Dia', INFO_CONTENT_SALDO_DIA));
        }
        const btnHeroReceitaDia = document.getElementById('btn-heroReceitaDia');
        if (btnHeroReceitaDia) {
            btnHeroReceitaDia.addEventListener('click', () => openInfoModal('Receita do Dia', INFO_CONTENT_RECEITA_DIA));
        }
        const btnHeroDespesaDia = document.getElementById('btn-heroDespesaDia');
        if (btnHeroDespesaDia) {
            btnHeroDespesaDia.addEventListener('click', () => openInfoModal('Despesa do Dia', INFO_CONTENT_DESPESA_DIA));
        }
        const btnHeroKmDia = document.getElementById('btn-heroKmDia');
        if (btnHeroKmDia) {
            btnHeroKmDia.addEventListener('click', () => openInfoModal('KM Rodados no Dia', INFO_CONTENT_KM_DIA));
        }
        renderDailyHero(entry);
        renderWeekSummary();
        setupCollapsibles();
    }

    function renderDailyHero(entry) {
        const totalGanhos = Object.keys(entry).filter(k => k.startsWith('ganhos')).reduce((acc, key) => acc + entry[key], 0);
        const despesaKeys = ['gasolina', 'gnv', 'eletroposto', 'alimentacao', 'pedagio', 'manutencao'];
        const totalDespesas = despesaKeys.reduce((acc, key) => acc + (entry[key] || 0), 0);
        const saldoDiario = totalGanhos - totalDespesas;
        const kmRodados = (entry.kmFinal || 0) - (entry.kmInicial || 0);

        const heroSaldoDiaEl = document.getElementById('hero-saldo-dia');
        const heroReceitaDiaEl = document.getElementById('hero-receita-dia');
        const heroDespesaDiaEl = document.getElementById('hero-despesa-dia');
        const heroKmDiaEl = document.getElementById('hero-km-dia');

        if (heroSaldoDiaEl) {
            heroSaldoDiaEl.textContent = formatCurrencyRounded(saldoDiario);
        }
        if (heroReceitaDiaEl) {
            heroReceitaDiaEl.textContent = formatCurrencyRounded(totalGanhos);
        }
        if (heroDespesaDiaEl) {
            heroDespesaDiaEl.textContent = formatCurrencyRounded(totalDespesas);
        }
        if (heroKmDiaEl) {
            heroKmDiaEl.textContent = `${kmRodados > 0 ? kmRodados.toFixed(0) : 0} km`;
        }
    }

    function setupWeekdayItemListeners(item) {
        const dateString = item.dataset.date;
        if (!dateString) return;

        const contentWrapper = item.querySelector('.swipe-content-wrapper');
        const entryInfo = item.querySelector('.entry-info');

        const navigateToDate = () => {
            state.currentDate = dateString;
            navigate('diario');
        };

        entryInfo.addEventListener('click', () => {
            if (!contentWrapper.classList.contains('is-swiped')) {
                navigateToDate();
            } else {
                closeActiveSwipeItem();
            }
        });

        item.querySelector('.swipe-btn-edit').addEventListener('click', (e) => {
            e.stopPropagation();
            closeActiveSwipeItem();
            navigateToDate();
        });

        item.querySelector('.swipe-btn-delete').addEventListener('click', async (e) => {
            e.stopPropagation();
            closeActiveSwipeItem();
            if (confirm(`Tem certeza que deseja limpar os dados do dia ${formatDateForButton(dateString)}?`)) {
                delete state.entries[dateString];
                await saveData();
                showNotification(`Dados de ${formatDateForButton(dateString)} limpos.`, 'info');
                renderDiario();
            }
        });

        let touchStartX = 0, touchCurrentX = 0, touchStartTime = 0;
        let isSwiping = false;
        const swipeThreshold = 50; 
        const maxSwipePx = 120; // Reduzido de 160

        item.addEventListener('touchstart', (e) => {
            if (e.target.closest('.btn-drag-handle')) return;
            touchStartX = e.touches[0].clientX;
            touchStartTime = Date.now();
            isSwiping = false; 
            contentWrapper.style.transition = 'none';
            if (state.activeSwipeItem && state.activeSwipeItem !== contentWrapper) {
                closeActiveSwipeItem();
            }
        }, { passive: true });

        item.addEventListener('touchmove', (e) => {
            touchCurrentX = e.touches[0].clientX;
            let diffX = touchCurrentX - touchStartX;
            if (Math.abs(diffX) > 10) isSwiping = true;
            if (isSwiping) {
                if (diffX > 0) diffX = 0; 
                if (diffX < -maxSwipePx) diffX = -maxSwipePx;
                contentWrapper.style.transform = `translateX(${diffX}px)`;
            }
        }, { passive: true });

        item.addEventListener('touchend', (e) => {
            if (!isSwiping) {
                contentWrapper.style.transition = 'transform 0.3s ease-out';
                return; 
            }
            const diffX = touchCurrentX - touchStartX;
            const swipeDuration = Date.now() - touchStartTime;
            const didSwipeOpen = (diffX < -swipeThreshold) || (diffX < -20 && swipeDuration < 250);
            contentWrapper.style.transition = 'transform 0.3s ease-out';
            if (didSwipeOpen) {
                contentWrapper.style.transform = `translateX(-${maxSwipePx}px)`;
                contentWrapper.classList.add('is-swiped');
                state.activeSwipeItem = contentWrapper;
            } else {
                contentWrapper.style.transform = 'translateX(0px)';
                contentWrapper.classList.remove('is-swiped');
                state.activeSwipeItem = null;
            }
        });
    }

    function renderWeekSummary() {
        const listEl = document.getElementById('week-summary-list');
        if (!listEl) return;
        listEl.innerHTML = '';
        const today = new Date(state.currentDate + 'T12:00:00');
        const dayOfWeek = today.getDay(); 
        const startOfWeek = new Date(today);
        startOfWeek.setDate(today.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1));
        const weekdays = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
        let hasDataForWeek = false;

        for (let i = 0; i < 7; i++) {
            const day = new Date(startOfWeek);
            day.setDate(startOfWeek.getDate() + i);
            const dateString = day.toISOString().split('T')[0];
            const entry = state.entries[dateString];
            const totalReceita = entry ? Object.keys(entry).filter(k => k.startsWith('ganhos')).reduce((acc, key) => acc + entry[key], 0) : 0;
            const despesaKeys = ['gasolina', 'gnv', 'eletroposto', 'alimentacao', 'pedagio', 'manutencao'];
            const totalDespesa = entry ? despesaKeys.reduce((acc, key) => acc + (entry[key] || 0), 0) : 0;
            
            if (totalReceita > 0 || totalDespesa > 0) {
                hasDataForWeek = true;
            }

            const li = document.createElement('li');
            li.className = 'week-summary-item swipe-container';
            if (dateString === state.currentDate) {
                li.classList.add('active');
            }
            li.dataset.date = dateString;

            li.innerHTML = `
                <div class="swipe-actions">
                    <button class="swipe-btn swipe-btn-edit">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-pencil"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>
                        <span>Editar</span>
                    </button>
                    <button class="swipe-btn swipe-btn-delete">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-trash-2"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg>
                        <span>Limpar</span>
                    </button>
                </div>
                <div class="swipe-content-wrapper">
                    <div class="entry-info">
                        <div class="info-main">
                            <span class="entry-category">${weekdays[(day.getDay() + 6) % 7]} (${day.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })})</span>
                        </div>
                        <div class="week-summary-actions">
                            <span class="entry-value success">${formatCurrencyRounded(totalReceita)}</span>
                            <span class="entry-value danger">${formatCurrencyRounded(totalDespesa)}</span>
                        </div>
                        <button class="btn-icon btn-drag-handle">
                            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-grip-vertical">
                                <circle cx="9" cy="12" r="1"/><circle cx="9" cy="5" r="1"/><circle cx="9" cy="19" r="1"/>
                                <circle cx="15" cy="12" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="19" r="1"/>
                            </svg>
                        </button>
                    </div>
                </div>
            `;
            listEl.appendChild(li);
            setupWeekdayItemListeners(li);
        }

        if (!hasDataForWeek) {
            listEl.innerHTML = '<li class="empty-state">Nenhum dado para esta semana.</li>';
        }

        // Calculate and render details for the new "Resumo da Semana (Detalhes)" card
        let totalKmWeek = 0;
        let totalDaysWorkedWeek = 0;
        let totalRevenueWeek = 0;
        let totalExpensesWeek = 0;

        for (let i = 0; i < 7; i++) {
            const day = new Date(startOfWeek);
            day.setDate(startOfWeek.getDate() + i);
            const dateString = day.toISOString().split('T')[0];
            const entry = state.entries[dateString];

            if (entry) {
                const diaReceita = Object.keys(entry).filter(k => k.startsWith('ganhos')).reduce((acc, key) => acc + entry[key], 0);
                const despesaKeys = ['gasolina', 'gnv', 'eletroposto', 'alimentacao', 'pedagio', 'manutencao'];
                const diaDespesa = despesaKeys.reduce((acc, key) => acc + (entry[key] || 0), 0);
                const diaKm = (entry.kmFinal || 0) - (entry.kmInicial || 0);

                if (diaKm > 0 || diaReceita > 0 || diaDespesa > 0) {
                    totalDaysWorkedWeek++;
                }
                totalKmWeek += diaKm;
                totalRevenueWeek += diaReceita;
                totalExpensesWeek += diaDespesa;
            }
        }

        const avgKmPerDayWeek = totalDaysWorkedWeek > 0 ? totalKmWeek / totalDaysWorkedWeek : 0;
        const avgRevenuePerDayWeek = totalDaysWorkedWeek > 0 ? totalRevenueWeek / totalDaysWorkedWeek : 0;
        const avgExpensesPerDayWeek = totalDaysWorkedWeek > 0 ? totalExpensesWeek / totalDaysWorkedWeek : 0;
        const grossProfitWeek = totalRevenueWeek - totalExpensesWeek;

        // Corrected logic for weekly goal percentage
        const monthlyNetGoal = state.settings.goal || 0;
        const monthlyWorkingDays = state.settings.workingDays || 21;

        // 1. Calculate proportional fixed expenses for the week
        let totalMonthlyFixedExpenses = 0;
        const monthForGoal = new Date(state.currentDate + 'T12:00:00');
        const currentMonth = monthForGoal.getMonth();
        const currentYear = monthForGoal.getFullYear();

        state.despesasFixas.forEach(desp => {
            const startDate = new Date(desp.dataInicio + 'T12:00:00');
            if (desp.tipo === 'recorrente') {
                const startYear = startDate.getFullYear();
                const startMonth = startDate.getMonth();
                if (startYear < currentYear || (startYear === currentYear && startMonth <= currentMonth)) {
                    totalMonthlyFixedExpenses += desp.valor;
                }
            } else if (desp.tipo === 'parcelada') {
                for (let i = 0; i < desp.parcelas; i++) {
                    const installmentDate = new Date(startDate);
                    installmentDate.setMonth(startDate.getMonth() + i);
                    if (installmentDate.getMonth() === currentMonth && installmentDate.getFullYear() === currentYear) {
                        totalMonthlyFixedExpenses += desp.valor;
                        break;
                    }
                }
            }
        });
        
        const dailyFixedExpenses = monthlyWorkingDays > 0 ? totalMonthlyFixedExpenses / monthlyWorkingDays : 0;
        const proportionalWeeklyFixedExpenses = dailyFixedExpenses * totalDaysWorkedWeek;

        // 2. Calculate real net profit for the week
        const realNetProfitWeek = grossProfitWeek - proportionalWeeklyFixedExpenses;

        // 3. Calculate the gross revenue goal for the week
        const weeklyGrossGoal = (monthlyNetGoal + totalMonthlyFixedExpenses) > 0 ? (monthlyNetGoal + totalMonthlyFixedExpenses) / 4.3 : 0;

        // Removed: weeklyGoalPercentage calculation

        // Update UI elements for the new summary structure
        // ... (other UI updates) ...

        const weekGrossGoalEl = document.getElementById('week-gross-goal');
        if (weekGrossGoalEl) weekGrossGoalEl.textContent = formatCurrencyRounded(weeklyGrossGoal);
        const weekNetGoalTargetEl = document.getElementById('week-net-goal-target');
        if (weekNetGoalTargetEl) weekNetGoalTargetEl.textContent = formatCurrencyRounded(weeklyNetGoalTarget);
        
        // Removed: weekGoalPercentageEl update
    }


    // ====================================================== 
    // 5. LÓGICA DAS CONFIGURAÇÕES
    // ====================================================== 
    function openSettingsModal() {
        const modal = document.getElementById('settings-modal');
        if (!modal) return;
        const elements = {
            goal: { btn: 'setting-btn-goal', val: 'setting-val-goal', key: 'goal', isMetric: false, format: formatCurrency },
            days: { btn: 'setting-btn-days', val: 'setting-val-days', key: 'workingDays', isMetric: true, format: (v) => v },
            priceKm: { btn: 'setting-btn-price-km', val: 'setting-val-price-km', key: 'pricePerKm', isMetric: false, format: formatCurrency },
            fuelEfficiency: { btn: 'setting-btn-fuel-efficiency', val: 'setting-val-fuel-efficiency', key: 'fuelEfficiency', isMetric: true, format: (v) => v },
            fuelPrice: { btn: 'setting-btn-fuel-price', val: 'setting-val-fuel-price', key: 'fuelPrice', isMetric: false, format: formatCurrency }
        };
            for (const el in elements) {
                const config = elements[el];
                const valueEl = document.getElementById(config.val);
                const buttonEl = document.getElementById(config.btn);
                const currentValue = state.settings[config.key];
                if (valueEl) valueEl.textContent = config.format(currentValue);
                if (buttonEl) {
                    buttonEl.onclick = () => {
                        openKeypad(currentValue, config.isMetric, false, (newValue) => {
                            state.settings[config.key] = newValue;
                            if (valueEl) valueEl.textContent = config.format(newValue);
                        });
                    };
                }
            }
        
            const themeToggle = document.getElementById('theme-toggle-container');
            if (themeToggle) {
                const currentTheme = document.documentElement.getAttribute('data-theme') || 'dark';
                const themeRadio = themeToggle.querySelector(`input[value="${currentTheme}"]`);
                if (themeRadio) {
                    themeRadio.checked = true;
                }
        
                themeToggle.addEventListener('change', (e) => {
                    const newTheme = e.target.value;
                    document.documentElement.setAttribute('data-theme', newTheme);
                    localStorage.setItem('theme', newTheme);
                });
            }
        
            document.getElementById('settings-confirm').onclick = saveSettings;        document.getElementById('settings-cancel').onclick = closeSettingsModal;
        document.getElementById('settings-manual').onclick = () => {
            closeSettingsModal(); openManualModal();
        };
        document.getElementById('btn-export-json').onclick = exportDataToJson;
        document.getElementById('btn-import-json').onclick = importDataFromJson;
        document.getElementById('btn-export-csv').onclick = exportDataToCsv;
        document.getElementById('btn-check-update').onclick = () => {
            showNotification('Verificando atualizações...', 'info');
            forceUpdate();
        };
        document.getElementById('btn-logout').onclick = () => {
            auth.signOut();
            localStorage.removeItem('loginTimestamp');
            closeSettingsModal();
            showNotification('Desconectado com sucesso!', 'info');
        };
        modal.classList.add('show');
    }

    async function forceUpdate() {
        try {
            // 1. Desregistrar todos os service workers
            const registrations = await navigator.serviceWorker.getRegistrations();
            for (const registration of registrations) {
                await registration.unregister();
            }

            // 2. Limpar todos os caches
            const keys = await caches.keys();
            await Promise.all(keys.map(key => caches.delete(key)));

            // 3. Notificar o usuário e recarregar
            showNotification('Aplicativo será recarregado para aplicar a atualização.', 'success');
            setTimeout(() => {
                window.location.reload(true);
            }, 1500);

        } catch (error) {
            console.error('Erro ao forçar a atualização:', error);
            showNotification('Falha ao tentar forçar a atualização.', 'error');
        }
    }

    function openManualModal() {
        const modal = document.getElementById('manual-modal');
        if (modal) {
            modal.classList.add('show');
            document.getElementById('manual-close').onclick = closeManualModal;
        }
    }
    function closeManualModal() {
        const modal = document.getElementById('manual-modal');
        if (modal) modal.classList.remove('show');
    }
    function openInfoModal(title, contentHtml) {
        if (!infoModal.modal) return;
        infoModal.title.textContent = title;
        infoModal.content.innerHTML = contentHtml;
        infoModal.modal.classList.add('show');
        infoModal.closeBtn.onclick = closeInfoModal;
    }
    function closeInfoModal() {
        if (infoModal.modal) infoModal.modal.classList.remove('show');
    }
    function closeSettingsModal() {
        const modal = document.getElementById('settings-modal');
        if (modal) modal.classList.remove('show');
    }
    async function saveSettings() {
        await saveData();
        closeSettingsModal();
        showNotification('Configurações salvas!', 'success');
        if (state.currentPage === 'diario') {
            renderDiario();
        }
    }

    function exportDataToJson() {
        const data = {
            entries: state.entries,
            despesasFixas: state.despesasFixas,
            paidExpenses: state.paidExpenses,
            settings: state.settings
        };
        const dataStr = JSON.stringify(data, null, 2);
        const blob = new Blob([dataStr], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `direcao_certa_backup_${new Date().toISOString().split('T')[0]}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showNotification('Backup salvo com sucesso!', 'success');
    }

    function importDataFromJson() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'application/json';
        input.onchange = async (e) => {
            const file = e.target.files[0];
            if (!file) {
                showNotification('Nenhum arquivo selecionado.', 'info');
                return;
            }
            const reader = new FileReader();
            reader.onload = async (event) => {
                try {
                    const importedData = JSON.parse(event.target.result);
                    // Merge or overwrite existing data
                    state.entries = { ...state.entries, ...importedData.entries };
                    state.despesasFixas = importedData.despesasFixas || [];
                    state.paidExpenses = { ...state.paidExpenses, ...importedData.paidExpenses };
                    state.settings = { ...state.settings, ...importedData.settings };

                    await saveData();
                    await saveFixedExpenses(); // Save fixed expenses separately as they are in a subcollection
                    showNotification('Dados restaurados com sucesso!', 'success');
                    closeSettingsModal();
                    navigate(state.currentPage); // Reload current page to reflect changes
                } catch (error) {
                    console.error("Erro ao importar dados:", error);
                    showNotification('Erro ao importar dados. Verifique se o arquivo é válido.', 'error');
                }
            };
            reader.readAsText(file);
        };
        input.click();
    }

    function exportDataToCsv() {
        let csvContent = "Tipo de Registro,Data,Categoria,Tipo,Valor,KM Inicial,KM Final,Hora Inicial,Hora Final,Status Pagamento,Data Pagamento\n";

        // Add settings
        csvContent += `Configuração,,"Meta de Ganhos (Líquido)",,"${state.settings.goal}",,,,,\n`;
        csvContent += `Configuração,,"Dias Trabalhados no Mês",,"${state.settings.workingDays}",,,,,\n`;
        csvContent += `Configuração,,"Valor Mínimo por KM",,"${state.settings.pricePerKm}",,,,,\n`;
        csvContent += `Configuração,,"Consumo (KM/L ou KM/m³)",,"${state.settings.fuelEfficiency}",,,,,\n`;
        csvContent += `Configuração,,"Preço do Combustível",,"${state.settings.fuelPrice}",,,,,\n`;
        csvContent += "\n"; // Add a blank line for separation

        // Add daily entries
        for (const dateString in state.entries) {
            const entry = state.entries[dateString];
            const commonFields = `${dateString},`;

            // Ganhos
            const ganhosKeys = ['ganhosUber', 'ganhosTaxi', 'ganhos99', 'ganhosIndriver', 'ganhosLigacoop', 'ganhosOutros'];
            ganhosKeys.forEach(key => {
                if (entry[key] > 0) {
                    const category = key.replace('ganhos', 'Ganhos ').replace(/([A-Z])/g, ' $1').trim();
                    csvContent += `${commonFields}"${category}","Receita",${entry[key]},,,,\n`;
                }
            });

            // Despesas Variáveis
            const despesaKeys = ['gasolina', 'gnv', 'eletroposto', 'alimentacao', 'pedagio', 'manutencao'];
            despesaKeys.forEach(key => {
                if (entry[key] > 0) {
                    const category = key.charAt(0).toUpperCase() + key.slice(1);
                    csvContent += `${commonFields}"${category}","Despesa Variável",${entry[key]},,,,\n`;
                }
            });

            // KM e Horas (only once per day, if available)
            if (entry.kmInicial || entry.kmFinal || entry.horaInicial !== "00:00" || entry.horaFinal !== "00:00") {
                csvContent += `${commonFields}"Métricas Diárias","Info",0,${entry.kmInicial || 0},${entry.kmFinal || 0},"${entry.horaInicial || '00:00'}","${entry.horaFinal || '00:00'}"\n`;
            }
        }

        // Add fixed expenses with paid status and date
        state.despesasFixas.forEach(desp => {
            const expenseStartDate = new Date(desp.dataInicio + 'T00:00:00');
            
            if (desp.tipo === 'recorrente') {
                // For recurring expenses, generate a row for each month from its start date up to the current date + 1 year
                // This provides a comprehensive view of all potential occurrences.
                const today = new Date();
                const oneYearFromNow = new Date(today.getFullYear() + 1, today.getMonth(), today.getDate());

                let currentMonth = new Date(expenseStartDate.getFullYear(), expenseStartDate.getMonth(), 1);

                while (currentMonth <= oneYearFromNow) { // Export for a year into the future
                    const monthKey = `${currentMonth.getFullYear()}-${String(currentMonth.getMonth() + 1).padStart(2, '0')}`;
                    const isPaid = state.paidExpenses[monthKey] && state.paidExpenses[monthKey][desp.id];
                    const paidDate = isPaid ? state.paidExpenses[monthKey][desp.id].paidDate : '';
                    const status = isPaid ? 'Pago' : 'Não Pago';
                    
                    const dueDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), expenseStartDate.getDate());
                    if (dueDate.getMonth() !== currentMonth.getMonth()) { 
                        dueDate.setDate(0); 
                    }
                    const formattedDueDate = dueDate.toISOString().split('T')[0];

                    csvContent += `Despesa Fixa,${formattedDueDate},"Despesa Fixa: ${desp.nome}","Recorrente",${desp.valor.toFixed(2)},,,,${status},${paidDate}\n`;
                    
                    currentMonth.setMonth(currentMonth.getMonth() + 1);
                }

            } else if (desp.tipo === 'parcelada') {
                // For installment expenses, generate a row for each installment
                for (let i = 0; i < desp.parcelas; i++) {
                    const installmentDate = new Date(expenseStartDate);
                    installmentDate.setMonth(expenseStartDate.getMonth() + i);
                    
                    const monthKey = `${installmentDate.getFullYear()}-${String(installmentDate.getMonth() + 1).padStart(2, '0')}`;
                    const isPaid = state.paidExpenses[monthKey] && state.paidExpenses[monthKey][desp.id];
                    const paidDate = isPaid ? state.paidExpenses[monthKey][desp.id].paidDate : '';
                    const status = isPaid ? 'Pago' : 'Não Pago';
                    const formattedInstallmentDate = installmentDate.toISOString().split('T')[0];

                    csvContent += `Despesa Fixa,${formattedInstallmentDate},"Despesa Fixa: ${desp.nome} (Parcela ${i + 1}/${desp.parcelas})","Parcelada",${desp.valor.toFixed(2)},,,,${status},${paidDate}\n`;
                }
            } else { // 'unica' type fixed expenses
                // For unique expenses, just export one row
                const monthKey = `${expenseStartDate.getFullYear()}-${String(expenseStartDate.getMonth() + 1).padStart(2, '0')}`;
                const isPaid = state.paidExpenses[monthKey] && state.paidExpenses[monthKey][desp.id];
                const paidDate = isPaid ? state.paidExpenses[monthKey][desp.id].paidDate : '';
                const status = isPaid ? 'Pago' : 'Não Pago';
                const formattedExpenseDate = expenseStartDate.toISOString().split('T')[0];

                csvContent += `Despesa Fixa,${formattedExpenseDate},"Despesa Fixa: ${desp.nome}","Única",${desp.valor.toFixed(2)},,,,${status},${paidDate}\n`;
            }
        });


        const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `direcao_certa_relatorio_${new Date().toISOString().split('T')[0]}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showNotification('Relatório CSV exportado com sucesso!', 'success');
    }

    // ====================================================== 
    // 6. LÓGICA DA ABA "CADASTRO" (Despesas Fixas)
    // ====================================================== 
    async function renderDespesasFixas() {
        const form = document.getElementById('fixed-expense-form');
        const nomeInput = document.getElementById('fixed-nome');
        const typeToggle = document.querySelectorAll('input[name="expense-type"]');
        const allFields = document.querySelectorAll('.form-fields');
        const savedListEl = document.getElementById('fixed-expense-saved-list');
        
        let expenseIdInput = document.getElementById('fixed-expense-id');
        if (!expenseIdInput) {
            expenseIdInput = document.createElement('input');
            expenseIdInput.type = 'hidden';
            expenseIdInput.id = 'fixed-expense-id';
            form.appendChild(expenseIdInput);
        }

        const unicaValueInput = document.getElementById('unica-value');
        const unicaDateInput = document.getElementById('unica-date');
        const recorrenteValueInput = document.getElementById('recorrente-value');
        const recorrenteDateInput = document.getElementById('recorrente-date');
        const parceladaValueInput = document.getElementById('parcelada-value');
        const parceladaInstallmentsInput = document.getElementById('parcelada-installments');
        const parceladaDateInput = document.getElementById('parcelada-date');
        const parceladaValueTypeToggle = document.querySelectorAll('input[name="parcelada-tipo-valor"]');
        const parceladaValueLabel = document.querySelector('label[for="parcelada-value"]');
        const unicaDateBtn = document.getElementById('unica-date-btn');
        const recorrenteDateBtn = document.getElementById('recorrente-date-btn');
        const parceladaDateBtn = document.getElementById('parcelada-date-btn');

        let formValues = { unica: { value: 0 }, recorrente: { value: 0 }, parcelada: { value: 0, installments: 0 } };
        const formElements = {
            form, nomeInput, expenseIdInput, typeToggle, allFields,
            unicaValueInput, unicaDateInput, unicaDateBtn,
            recorrenteValueInput, recorrenteDateInput, recorrenteDateBtn,
            parceladaValueInput, parceladaInstallmentsInput, parceladaDateInput, parceladaDateBtn,
            formValues
        };

        const today = new Date().toISOString().split('T')[0];
        unicaDateInput.value = today;
        recorrenteDateInput.value = today;
        parceladaDateInput.value = today;

        if (unicaDateBtn) {
            unicaDateBtn.textContent = formatDateForButton(today);
            unicaDateBtn.addEventListener('click', () => { try { unicaDateInput.showPicker(); } catch (error) { unicaDateInput.click(); } });
            unicaDateInput.addEventListener('change', () => { unicaDateBtn.textContent = formatDateForButton(unicaDateInput.value); });
        }
        if (recorrenteDateBtn) {
            recorrenteDateBtn.textContent = formatDateForButton(today);
            recorrenteDateBtn.addEventListener('click', () => { try { recorrenteDateInput.showPicker(); } catch (error) { recorrenteDateInput.click(); } });
            recorrenteDateInput.addEventListener('change', () => { recorrenteDateBtn.textContent = formatDateForButton(recorrenteDateInput.value); });
        }
        if (parceladaDateBtn) {
            parceladaDateBtn.textContent = formatDateForButton(today);
            parceladaDateBtn.addEventListener('click', () => { try { parceladaDateInput.showPicker(); } catch (error) { parceladaDateInput.click(); } });
            parceladaDateInput.addEventListener('change', () => { parceladaDateBtn.textContent = formatDateForButton(parceladaDateInput.value); });
        }

        typeToggle.forEach(input => {
            input.addEventListener('change', (e) => {
                const selectedType = e.target.value;
                allFields.forEach(fieldDiv => {
                    fieldDiv.style.display = (fieldDiv.dataset.type === selectedType) ? 'block' : 'none';
                });
            });
        });

        parceladaValueTypeToggle.forEach(input => {
            input.addEventListener('change', (e) => {
                parceladaValueLabel.textContent = (e.target.value === 'total') ? 'Valor Total (R$)' : 'Valor da Parcela (R$)';
            });
        });

        const setupCurrencyKeypad = (input, typeKey) => {
            input.addEventListener('click', () => {
                openKeypad(formValues[typeKey].value, false, false, (newValue) => {
                    formValues[typeKey].value = newValue;
                    input.value = formatCurrencyRounded(newValue);
                });
            });
        };
        const setupMetricKeypad = (input, typeKey, fieldKey) => {
            input.addEventListener('click', () => {
                openKeypad(formValues[typeKey][fieldKey], true, false, (newValue) => {
                    formValues[typeKey][fieldKey] = newValue;
                    input.value = newValue;
                });
            });
        };

        setupCurrencyKeypad(unicaValueInput, 'unica');
        setupCurrencyKeypad(recorrenteValueInput, 'recorrente');
        setupCurrencyKeypad(parceladaValueInput, 'parcelada');
        setupMetricKeypad(parceladaInstallmentsInput, 'parcelada', 'installments');

        form.onsubmit = async (e) => {
            e.preventDefault();
            const id = expenseIdInput.value; 
            const isEditing = !!id;
            const nome = nomeInput.value.trim();
            if (!nome) { showNotification("A descrição é obrigatória.", "error"); return; }
            const selectedType = document.querySelector('input[name="expense-type"]:checked').value;
            let expenseData = { nome };
            if (selectedType === 'unica') {
                const valor = formValues.unica.value; const data = unicaDateInput.value;
                if (valor <= 0 || !data) { showNotification("Preencha Valor e Data para despesa Única.", "error"); return; }
                expenseData = { ...expenseData, tipo: 'parcelada', valor, parcelas: 1, dataInicio: data };
            } else if (selectedType === 'recorrente') {
                const valor = formValues.recorrente.value; const data = recorrenteDateInput.value;
                if (valor <= 0 || !data) { showNotification("Preencha Valor e Data de Início para despesa Recorrente.", "error"); return; }
                expenseData = { ...expenseData, tipo: 'recorrente', valor, parcelas: 0, dataInicio: data };
            } else if (selectedType === 'parcelada') {
                let valorParcela = formValues.parcelada.value; const parcelas = formValues.parcelada.installments; const data = parceladaDateInput.value;
                const tipoValor = document.querySelector('input[name="parcelada-tipo-valor"]:checked').value;
                if (valorParcela <= 0 || parcelas <= 0 || !data) { showNotification("Preencha Valor, Nº de Parcelas e Data para despesa Parcelada.", "error"); return; }
                if (tipoValor === 'total') { valorParcela = valorParcela / parcelas; }
                expenseData = { ...expenseData, tipo: 'parcelada', valor: valorParcela, parcelas, dataInicio: data };
            }
            try {
                if (isEditing) {
                    await state.db.collection('users').doc(state.userUid).collection('despesasFixas').doc(id).set(expenseData, { merge: true });
                    showNotification("Despesa atualizada!", "success");
                } else {
                    await state.db.collection('users').doc(state.userUid).collection('despesasFixas').add(expenseData);
                    showNotification("Despesa salva!", "success");
                }
                await loadFixedExpenses(); 
            } catch (error) {
                console.error("Erro ao salvar despesa fixa no Firestore:", error);
                showNotification("Erro ao salvar despesa.", "error");
            }
            nomeInput.value = ''; expenseIdInput.value = '';
            form.querySelector('button[type="submit"]').textContent = "Salvar Despesa";
            formValues.unica.value = 0; formValues.recorrente.value = 0; formValues.parcelada.value = 0; formValues.parcelada.installments = 0;
            unicaValueInput.value = ''; recorrenteValueInput.value = ''; parceladaValueInput.value = ''; parceladaInstallmentsInput.value = '';
            const today = new Date().toISOString().split('T')[0];
            unicaDateInput.value = today; recorrenteDateInput.value = today; parceladaDateInput.value = today;
            if(unicaDateBtn) unicaDateBtn.textContent = formatDateForButton(today);
            if(recorrenteDateBtn) recorrenteDateBtn.textContent = formatDateForButton(today);
            if(parceladaDateBtn) parceladaDateBtn.textContent = formatDateForButton(today);
            document.querySelector('input[name="expense-type"][value="unica"]').checked = true;
            allFields.forEach(fieldDiv => { fieldDiv.style.display = (fieldDiv.dataset.type === 'unica') ? 'block' : 'none'; });
            renderSavedFixedExpenses(savedListEl, formElements);
            renderMonthlySummary();
        };

        renderSavedFixedExpenses(savedListEl, formElements);
        renderMonthlySummary();
    }

    function populateFormForEdit(id, formElements) {
        if (!formElements) { return; }
        const despesa = state.despesasFixas.find(d => d.id === id);
        if (!despesa) return;
        const { 
            form, nomeInput, expenseIdInput, allFields, 
            unicaValueInput, unicaDateInput, unicaDateBtn,
            recorrenteValueInput, recorrenteDateInput, recorrenteDateBtn,
            parceladaValueInput, parceladaInstallmentsInput, parceladaDateInput, parceladaDateBtn,
            formValues 
        } = formElements;
        expenseIdInput.value = despesa.id; nomeInput.value = despesa.nome;
        let tipo = despesa.tipo;
        if (tipo === 'parcelada' && despesa.parcelas === 1) tipo = 'unica';
        document.querySelector(`input[name="expense-type"][value="${tipo}"]`).checked = true;
        allFields.forEach(fieldDiv => { fieldDiv.style.display = (fieldDiv.dataset.type === tipo) ? 'block' : 'none'; });
        if (tipo === 'unica') {
            formValues.unica.value = despesa.valor; unicaValueInput.value = formatCurrency(despesa.valor);
            unicaDateInput.value = despesa.dataInicio;
            if (unicaDateBtn) unicaDateBtn.textContent = formatDateForButton(despesa.dataInicio);
        } else if (tipo === 'recorrente') {
            formValues.recorrente.value = despesa.valor; recorrenteValueInput.value = formatCurrency(despesa.valor);
            recorrenteDateInput.value = despesa.dataInicio;
            if (recorrenteDateBtn) recorrenteDateBtn.textContent = formatDateForButton(despesa.dataInicio);
        } else if (tipo === 'parcelada') {
            formValues.parcelada.value = despesa.valor; formValues.parcelada.installments = despesa.parcelas;
            parceladaValueInput.value = formatCurrency(despesa.valor); parceladaInstallmentsInput.value = despesa.parcelas;
            parceladaDateInput.value = despesa.dataInicio;
            if (parceladaDateBtn) parceladaDateBtn.textContent = formatDateForButton(despesa.dataInicio);
        }
        unicaDateInput.value = despesa.dataInicio; recorrenteDateInput.value = despesa.dataInicio; parceladaDateInput.value = despesa.dataInicio;
        if (unicaDateBtn) unicaDateBtn.textContent = formatDateForButton(despesa.dataInicio);
        if (recorrenteDateBtn) recorrenteDateBtn.textContent = formatDateForButton(despesa.dataInicio);
        if (parceladaDateBtn) parceladaDateBtn.textContent = formatDateForButton(despesa.dataInicio);
        form.querySelector('button[type="submit"]').textContent = "Atualizar Despesa";
        window.scrollTo({ top: 0, behavior: 'smooth' });
        nomeInput.focus();
    }

    async function deleteFixedExpense(id) {
        if (!state.userUid) { return; }
        try {
            await state.db.collection('users').doc(state.userUid).collection('despesasFixas').doc(id).delete();
            showNotification("Despesa excluída!", "success");
            await loadFixedExpenses(); 
            if (state.currentPage === 'cadastro') {
                await renderDespesasFixas();
            } else if (state.currentPage === 'diario') {
                await renderDiario();
            }
        } catch (error) {
            console.error("Erro ao excluir despesa fixa do Firestore:", error);
            showNotification("Erro ao excluir despesa.", "error");
        }
    }
    
    function renderSavedFixedExpenses(listElement, formElements) {
        listElement.innerHTML = '';
        if (state.despesasFixas.length === 0) {
            listElement.innerHTML = '<li class="empty-state">Nenhuma despesa salva.</li>';
            return;
        }

        const sortedExpenses = [...state.despesasFixas].sort((a, b) => new Date(b.dataInicio) - new Date(a.dataInicio));

        sortedExpenses.forEach(desp => {
            const li = document.createElement('li');
            li.className = 'monthly-expense-item swipe-container';
            li.dataset.id = desp.id;
            
            const valorFormatado = formatCurrencyRounded(desp.valor);
            const dataInicio = new Date(desp.dataInicio + 'T12:00:00');
            const dataInicioLabel = formatDateToDDMMYY(desp.dataInicio);
            const dataVencimentoLabel = formatDateToDDMMYY(desp.dataInicio);

            let contextoLabel = '', dataFimLabel = '', tipoLabelCompleto = '';
            if (desp.tipo === 'recorrente') {
                contextoLabel = 'Recorrente'; tipoLabelCompleto = 'Recorrente'; dataFimLabel = 'Despesa Recorrente';
            } else if (desp.parcelas === 1) {
                contextoLabel = 'Única'; tipoLabelCompleto = 'Única'; dataFimLabel = dataInicioLabel;
            } else {
                const today = new Date();
                const monthsElapsed = (today.getFullYear() - dataInicio.getFullYear()) * 12 + (today.getMonth() - dataInicio.getMonth());
                let currentInstallment = monthsElapsed;
                if (today.getDate() < dataInicio.getDate()) currentInstallment--;
                currentInstallment = Math.max(1, Math.min(currentInstallment + 1, desp.parcelas));
                contextoLabel = `Parcela ${currentInstallment}/${desp.parcelas}`;
                tipoLabelCompleto = `Parcelada (${desp.parcelas}x)`;
                const endDate = new Date(dataInicio);
                endDate.setMonth(dataInicio.getMonth() + desp.parcelas - 1);
                dataFimLabel = formatDateToDDMMYY(endDate.toISOString().split('T')[0]);
            }

            li.innerHTML = `
                <div class="swipe-actions">
                    <button class="swipe-btn swipe-btn-edit">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-pencil"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>
                        <span>Editar</span>
                    </button>
                    <button class="swipe-btn swipe-btn-delete">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-trash-2"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/></svg>
                        <span>Excluir</span>
                    </button>
                </div>
                <div class="swipe-content-wrapper">
                    <div class="entry-info">
                        <div class="info-main">
                            <span class="entry-title">${desp.nome}</span>
                            <span class="entry-category">Vencimento: ${dataVencimentoLabel}</span>
                        </div>
                        <div class="info-due">
                            <span class="entry-value danger">${valorFormatado}</span>
                        </div>
                        <button class="btn-icon btn-drag-handle">
                            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-grip-vertical">
                                <circle cx="9" cy="12" r="1"/><circle cx="9" cy="5" r="1"/><circle cx="9" cy="19" r="1"/>
                                <circle cx="15" cy="12" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="19" r="1"/>
                            </svg>
                        </button>
                    </div>
                    <div class="expense-details collapsible-content collapsed">
                        <div class="detail-item">
                            <span class="detail-label">Tipo</span>
                            <span class="detail-value type">${tipoLabelCompleto}</span>
                        </div>
                        <div class="detail-item">
                            <span class="detail-label">Valor ${desp.tipo === 'parcelada' && desp.parcelas > 1 ? 'da Parcela' : ''}</span>
                            <span class="detail-value value">${formatCurrency(desp.valor)}</span>
                        </div>
                        <div class="detail-item">
                            <span class="detail-label">Primeiro Vencimento</span>
                            <span class="detail-value date">${dataInicioLabel}</span>
                        </div>
                        <div class="detail-item">
                            <span class="detail-label">Último Vencimento</span>
                            <span class="detail-value date">${dataFimLabel}</span>
                        </div>
                    </div>
                </div>
            `;
            listElement.appendChild(li);
            setupExpenseItemListeners(li, desp.id, formElements);
        });
    }

    // ====================================================== 
    // 7. LÓGICA DO RESUMO MENSAL
    // ====================================================== 
    function renderMonthlySummary() {
        const unpaidList = document.getElementById('unpaid-expenses-list');
        const paidList = document.getElementById('paid-expenses-list');
        if (!unpaidList || !paidList) return;
        unpaidList.innerHTML = ''; paidList.innerHTML = '';
        const today = new Date();
        const currentMonth = today.getMonth();
        const currentYear = today.getFullYear();
        const monthKey = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}`;
        const dueExpenses = [];
        state.despesasFixas.forEach(desp => {
            const startDate = new Date(desp.dataInicio + 'T12:00:00');
            let dueDate = null;
            if (desp.tipo === 'recorrente') {
                const startYear = startDate.getFullYear(); const startMonth = startDate.getMonth();
                if (startYear < currentYear || (startYear === currentYear && startMonth <= currentMonth)) {
                    dueDate = new Date(currentYear, currentMonth, startDate.getDate());
                    if (dueDate.getMonth() !== currentMonth) dueDate = new Date(currentYear, currentMonth + 1, 0);
                    dueExpenses.push({ ...desp, dueDate });
                }
            } else if (desp.tipo === 'parcelada') {
                for (let i = 0; i < desp.parcelas; i++) {
                    const installmentDate = new Date(startDate);
                    installmentDate.setMonth(startDate.getMonth() + i);
                    if (installmentDate.getMonth() === currentMonth && installmentDate.getFullYear() === currentYear) {
                        dueDate = installmentDate;
                        dueExpenses.push({ ...desp, dueDate, currentInstallment: i + 1 });
                        break; 
                    }
                }
            }
        });

        const paidMonthDataOrArray = state.paidExpenses[monthKey] || {};
        let paidMonthData = {};
        if (Array.isArray(paidMonthDataOrArray)) {
            paidMonthDataOrArray.forEach(id => {
                paidMonthData[id] = { paidDate: '1970-01-01' }; // Placeholder for migration
            });
        } else {
            paidMonthData = paidMonthDataOrArray;
        }
        const paidIds = Object.keys(paidMonthData);

        dueExpenses.sort((a, b) => a.dueDate - b.dueDate);
        let unpaidCount = 0, paidCount = 0;
        dueExpenses.forEach(desp => {
            const isPaid = paidIds.includes(desp.id);
            const li = document.createElement('li');
            li.className = 'monthly-expense-item swipe-container';
            li.dataset.id = desp.id;
            li.dataset.monthKey = monthKey;

            let contextoLabel = '';
            if (desp.tipo === 'recorrente') {
                contextoLabel = 'Recorrente';
            } else if (desp.parcelas === 1) { 
                contextoLabel = 'Única';
            } else { 
                contextoLabel = `Parcela ${desp.currentInstallment}/${desp.parcelas}`;
            }
            const valorFormatado = formatCurrencyRounded(desp.valor);
            const formattedDate = desp.dueDate.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
            
            let dateInfo;
            if (isPaid) {
                const paymentDate = paidMonthData[desp.id]?.paidDate;
                if (paymentDate && paymentDate !== '1970-01-01') {
                    const formattedPaymentDate = formatDateToDDMMYY(paymentDate);
                    dateInfo = `<span class="entry-category">Pago em: ${formattedPaymentDate}</span>`;
                } else {
                    // For migrated items without a real date
                    dateInfo = `<span class="entry-category">Pago (data não registrada)</span>`;
                }
            } else {
                const formattedDueDateShort = desp.dueDate.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
                dateInfo = `<span class="entry-category">Vencimento: ${formattedDueDateShort}</span>`;
            }

            li.innerHTML = `
                <div class="swipe-actions">
                    <button class="swipe-btn swipe-btn-pay ${isPaid ? 'paid' : ''}" data-id="${desp.id}" data-month="${monthKey}">
                        ${isPaid ? 'Paga' : 'Pagar'}
                    </button>
                </div>
                <div class="swipe-content-wrapper">
                    <div class="entry-info" data-target="monthly-expense-details-${desp.id}">
                        <div class="info-main">
                            <span class="entry-title">${desp.nome}</span>
                            ${dateInfo}
                        </div>
                        <div class="info-due">
                            <span class="entry-value danger">${valorFormatado}</span>
                        </div>
                        <button class="btn-icon btn-drag-handle">
                            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-grip-vertical">
                                <circle cx="9" cy="12" r="1"/><circle cx="9" cy="5" r="1"/><circle cx="9" cy="19" r="1"/>
                                <circle cx="15" cy="12" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="19" r="1"/>
                            </svg>
                        </button>
                    </div>
                    <div id="monthly-expense-details-${desp.id}" class="expense-details collapsible-content collapsed">
                        <div class="detail-item">
                            <span class="detail-label">Tipo</span>
                            <span class="detail-value type">${contextoLabel}</span>
                        </div>
                        <div class="detail-item">
                            <span class="detail-label">Vencimento</span>
                            <span class="detail-value date">${formattedDate}</span>
                        </div>
                    </div>
                </div>
            `;
            if (isPaid) { paidList.appendChild(li); paidCount++; } 
            else { unpaidList.appendChild(li); unpaidCount++; }
            setupMonthlyExpenseItemListeners(li, desp.id, monthKey);
        });
        if (unpaidCount === 0) unpaidList.innerHTML = '<li class="empty-state">Nenhuma despesa a pagar este mês.</li>';
        if (paidCount === 0) paidList.innerHTML = '<li class="empty-state">Nenhuma despesa paga este mês.</li>';
    }

    // Nova função para configurar listeners de itens de despesa mensal
    function setupMonthlyExpenseItemListeners(item, expenseId, monthKey) {
        const contentWrapper = item.querySelector('.swipe-content-wrapper');
        const entryInfo = item.querySelector('.entry-info');
        const payButton = item.querySelector('.swipe-btn-pay');
        const collapsibleContent = item.querySelector('.expense-details'); // Changed class here

        payButton.addEventListener('click', async (e) => {
            e.stopPropagation();
            closeActiveSwipeItem();
            await toggleExpensePaidStatus(expenseId, monthKey);
        });

        entryInfo.addEventListener('click', (e) => {
            if (state.activeSwipeItem === contentWrapper) {
                closeActiveSwipeItem();
            } else if (!e.target.closest('.btn-drag-handle')) { // Evita que o clique no drag handle expanda/colapse
                // Toggle collapse/expand
                collapsibleContent.classList.toggle('collapsed'); // Removed entryInfo.classList.toggle('collapsed');
            }
        });

        let touchStartX = 0, touchCurrentX = 0, touchStartTime = 0;
        let isSwiping = false;
        const swipeThreshold = 50; 
        const maxSwipePx = 60; // Apenas um botão "Pagar"

        item.addEventListener('touchstart', (e) => {
            if (e.target.closest('.btn-drag-handle')) return;
            touchStartX = e.touches[0].clientX;
            touchStartTime = Date.now();
            isSwiping = false; 
            contentWrapper.style.transition = 'none';
            if (state.activeSwipeItem && state.activeSwipeItem !== contentWrapper) {
                closeActiveSwipeItem();
            }
        }, { passive: true });

        item.addEventListener('touchmove', (e) => {
            touchCurrentX = e.touches[0].clientX;
            let diffX = touchCurrentX - touchStartX;
            if (Math.abs(diffX) > 10) isSwiping = true;
            if (isSwiping) {
                if (diffX > 0) diffX = 0; 
                if (diffX < -maxSwipePx) diffX = -maxSwipePx;
                contentWrapper.style.transform = `translateX(${diffX}px)`;
            }
        }, { passive: true });

        item.addEventListener('touchend', (e) => {
            if (!isSwiping) {
                contentWrapper.style.transition = 'transform 0.3s ease-out';
                return; 
            }
            const diffX = touchCurrentX - touchStartX;
            const swipeDuration = Date.now() - touchStartTime;
            const didSwipeOpen = (diffX < -swipeThreshold) || (diffX < -20 && swipeDuration < 250);
            contentWrapper.style.transition = 'transform 0.3s ease-out';
            if (didSwipeOpen) {
                contentWrapper.style.transform = `translateX(-${maxSwipePx}px)`;
                contentWrapper.classList.add('is-swiped');
                state.activeSwipeItem = contentWrapper;
            } else {
                contentWrapper.style.transform = 'translateX(0px)';
                contentWrapper.classList.remove('is-swiped');
                state.activeSwipeItem = null;
            }
        });
    }

    async function toggleExpensePaidStatus(expenseId, monthKey) {
        if (!state.paidExpenses[monthKey]) {
            state.paidExpenses[monthKey] = {};
        }

        // Ad-hoc migration for a month's data if it's still an array
        if (Array.isArray(state.paidExpenses[monthKey])) {
            const oldArray = state.paidExpenses[monthKey];
            state.paidExpenses[monthKey] = {};
            oldArray.forEach(id => {
                // For migrated items, we don't have a paid date, so we use a placeholder.
                // When it's toggled off and on again, it will get a new date.
                state.paidExpenses[monthKey][id] = { paidDate: '1970-01-01' }; // Placeholder for already paid items
            });
        }

        const paidMonth = state.paidExpenses[monthKey];

        if (paidMonth[expenseId]) {
            // Is paid, so un-pay
            delete paidMonth[expenseId];
        } else {
            // Is not paid, so pay
            paidMonth[expenseId] = {
                paidDate: new Date().toISOString().split('T')[0]
            };
        }
        await saveData();
        renderMonthlySummary();
    }

    // ====================================================== 
    // 8. LÓGICA DA ABA "RELATÓRIOS"
    // ====================================================== 
    function renderRelatorios() {
        const startDateInput = document.getElementById('report-start-date');
        const endDateInput = document.getElementById('report-end-date');
        const startDateBtn = document.getElementById('report-start-date-btn');
        const endDateBtn = document.getElementById('report-end-date-btn');
        const formatDateLocal = (date) => date.toISOString().split('T')[0];
        const today = new Date();
        const firstDayOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
        const lastDayOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0); 
        const initialStartDate = formatDateLocal(firstDayOfMonth);
        const initialEndDate = formatDateLocal(lastDayOfMonth); 
        startDateInput.value = initialStartDate; endDateInput.value = initialEndDate;
        startDateBtn.textContent = formatDateForButton(initialStartDate);
        endDateBtn.textContent = formatDateForButton(initialEndDate);
        [startDateBtn, endDateBtn].forEach(btn => {
            const input = btn === startDateBtn ? startDateInput : endDateInput;
            btn.addEventListener('click', () => { try { input.showPicker(); } catch (e) { input.click(); } });
        });
        [startDateInput, endDateInput].forEach(input => {
            input.addEventListener('change', () => {
                if (input === startDateInput) startDateBtn.textContent = formatDateForButton(input.value);
                else endDateBtn.textContent = formatDateForButton(input.value);
                updateReport();
            });
        });
        if (typeof Chart === 'undefined') {
            showNotification("Erro: Biblioteca de gráficos (Chart.js) não carregou.", "error");
        } else {
            updateReport();
        }
    }
    function updateReport() {
        const startDate = new Date(document.getElementById('report-start-date').value + 'T00:00:00');
        const endDate = new Date(document.getElementById('report-end-date').value + 'T23:59:59');
        if (isNaN(startDate) || isNaN(endDate) || startDate > endDate) { return; }
        let receitaBruta = 0, despesasVariaveis = 0, despesasFixasPeriodo = 0, totalKm = 0, totalHoras = 0, despesaCombustivel = 0, daysWorked = 0;
        let expenseBreakdown = {}; 
        let earningsBreakdown = {};
        let weekdayPerformanceReportPeriod = { 0: {lucro:0, dias:0}, 1: {lucro:0, dias:0}, 2: {lucro:0, dias:0}, 3: {lucro:0, dias:0}, 4: {lucro:0, dias:0}, 5: {lucro:0, dias:0}, 6: {lucro:0, dias:0} };
        for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
            const dateString = d.toISOString().split('T')[0];
            const entry = state.entries[dateString];
            if (entry) {
                const diaReceita = Object.keys(entry).filter(k => k.startsWith('ganhos')).reduce((acc, key) => acc + entry[key], 0);
                const despesaKeys = ['gasolina', 'gnv', 'eletroposto', 'alimentacao', 'pedagio', 'manutencao'];
                const diaDespesaVariavel = despesaKeys.reduce((acc, key) => acc + (entry[key] || 0), 0);
                const diaKm = (entry.kmFinal || 0) - (entry.kmInicial || 0);
                const diaHoras = calculateHours(entry.horaInicial, entry.horaFinal);
                if (diaKm > 0 || diaReceita > 0) daysWorked++;
                receitaBruta += diaReceita; despesasVariaveis += diaDespesaVariavel;
                totalKm += diaKm > 0 ? diaKm : 0; totalHoras += diaHoras;
                const diaCombustivel = (entry.gasolina || 0) + (entry.gnv || 0) + (entry.eletroposto || 0);
                despesaCombustivel += diaCombustivel;
                expenseBreakdown['Combustível'] = (expenseBreakdown['Combustível'] || 0) + diaCombustivel;
                expenseBreakdown['Alimentação'] = (expenseBreakdown['Alimentação'] || 0) + (entry.alimentacao || 0);
                expenseBreakdown['Manutenção'] = (expenseBreakdown['Manutenção'] || 0) + (entry.manutencao || 0);
                expenseBreakdown['Pedágio/Outros'] = (expenseBreakdown['Pedágio/Outros'] || 0) + (entry.pedagio || 0);
                
                earningsBreakdown['Uber'] = (earningsBreakdown['Uber'] || 0) + (entry.ganhosUber || 0);
                earningsBreakdown['99'] = (earningsBreakdown['99'] || 0) + (entry.ganhos99 || 0);
                earningsBreakdown['Indriver'] = (earningsBreakdown['Indriver'] || 0) + (entry.ganhosIndriver || 0);
                earningsBreakdown['Ligacoop'] = (earningsBreakdown['Ligacoop'] || 0) + (entry.ganhosLigacoop || 0);
                earningsBreakdown['Taxi'] = (earningsBreakdown['Taxi'] || 0) + (entry.ganhosTaxi || 0);
                earningsBreakdown['Outros'] = (earningsBreakdown['Outros'] || 0) + (entry.ganhosOutros || 0);

                const dayOfWeek = d.getDay(); 
                weekdayPerformanceReportPeriod[dayOfWeek].lucro += (diaReceita - diaDespesaVariavel);
                if (diaHoras > 0 || diaReceita > 0) weekdayPerformanceReportPeriod[dayOfWeek].dias++;
            }
        }
        state.despesasFixas.forEach(desp => {
            const expenseName = desp.nome || 'Despesa Fixa';
            if (desp.tipo === 'recorrente') {
                const expenseStartDate = new Date(desp.dataInicio + 'T00:00:00');
                const dailyValue = desp.valor / 30; 
                const start = new Date(Math.max(startDate, expenseStartDate)); const end = endDate;
                if (end >= start) {
                    const activeDays = (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24) + 1;
                    const proratedValue = activeDays * dailyValue;
                    despesasFixasPeriodo += proratedValue;
                    expenseBreakdown[expenseName] = (expenseBreakdown[expenseName] || 0) + proratedValue;
                }
            } else if (desp.tipo === 'parcelada') {
                for (let i = 0; i < desp.parcelas; i++) {
                    const installmentDate = new Date(desp.dataInicio + 'T12:00:00');
                    installmentDate.setMonth(installmentDate.getMonth() + i);
                    if (installmentDate >= startDate && installmentDate <= endDate) {
                        despesasFixasPeriodo += desp.valor;
                        expenseBreakdown[expenseName] = (expenseBreakdown[expenseName] || 0) + desp.valor;
                    }
                }
            }
        });

        // Calculate weekdayPerformance for the current calendar week
        let weekdayPerformanceCurrentWeek = { 0: {lucro:0, dias:0}, 1: {lucro:0, dias:0}, 2: {lucro:0, dias:0}, 3: {lucro:0, dias:0}, 4: {lucro:0, dias:0}, 5: {lucro:0, dias:0}, 6: {lucro:0, dias:0} };
        const today = new Date(state.currentDate + 'T00:00:00');
        const dayOfWeek = today.getDay(); // 0 for Sunday, 1 for Monday, etc.
        const startOfCurrentWeek = new Date(today);
        startOfCurrentWeek.setDate(today.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1)); // Starts on Monday

        for (let i = 0; i < 7; i++) {
            const day = new Date(startOfCurrentWeek);
            day.setDate(startOfCurrentWeek.getDate() + i);
            const dateString = day.toISOString().split('T')[0];
            const entry = state.entries[dateString];

            if (entry) {
                const diaReceita = Object.keys(entry).filter(k => k.startsWith('ganhos')).reduce((acc, key) => acc + entry[key], 0);
                const despesaKeys = ['gasolina', 'gnv', 'eletroposto', 'alimentacao', 'pedagio', 'manutencao'];
                const diaDespesaVariavel = despesaKeys.reduce((acc, key) => acc + (entry[key] || 0), 0);
                const diaHoras = calculateHours(entry.horaInicial, entry.horaFinal);

                const currentDayOfWeek = day.getDay(); // 0-6
                weekdayPerformanceCurrentWeek[currentDayOfWeek].lucro += (diaReceita - diaDespesaVariavel);
                if (diaHoras > 0 || diaReceita > 0) weekdayPerformanceCurrentWeek[currentDayOfWeek].dias++;
            }
        }

        const despesaTotal = despesasVariaveis + despesasFixasPeriodo;
        const lucroLiquido = receitaBruta - despesaTotal;
        const ganhoBruto = receitaBruta - despesasVariaveis;
        const custoKm = totalKm > 0 ? despesaTotal / totalKm : 0;
        const lucroKm = totalKm > 0 ? lucroLiquido / totalKm : 0;
        const receitaKmSemFixas = totalKm > 0 ? (receitaBruta - despesasVariaveis) / totalKm : 0;
        const lucroHora = totalHoras > 0 ? lucroLiquido / totalHoras : 0;
        const lucroHoraBruto = totalHoras > 0 ? ganhoBruto / totalHoras : 0;
        const ganhoPorDia = daysWorked > 0 ? receitaBruta / daysWorked : 0;
        const ganhoPorDiaLiquido = daysWorked > 0 ? lucroLiquido / daysWorked : 0;
        const taxaCombustivel = receitaBruta > 0 ? (despesaCombustivel / receitaBruta) * 100 : 0;
        const mediaLucroDiario = daysWorked > 0 ? lucroLiquido / daysWorked : 0;
        const pontoEquilibrio = mediaLucroDiario > 0 ? despesasFixasPeriodo / mediaLucroDiario : 0;
        document.getElementById('report-receita-bruta').textContent = formatCurrencyRounded(receitaBruta);
        document.getElementById('report-despesa-total').textContent = formatCurrencyRounded(despesaTotal);
        document.getElementById('report-ganho-bruto').textContent = formatCurrencyRounded(ganhoBruto);
        document.getElementById('report-lucro-liquido').textContent = formatCurrencyRounded(lucroLiquido);
        document.getElementById('report-total-km').textContent = `${totalKm.toFixed(0)} km`;
        document.getElementById('report-custo-km').textContent = formatCurrencyRounded(custoKm);
        document.getElementById('report-receita-km').textContent = formatCurrencyRounded(lucroKm);
        document.getElementById('report-receita-km-sem-fixas').textContent = formatCurrencyRounded(receitaKmSemFixas);
        document.getElementById('report-lucro-hora').textContent = `${formatCurrencyRounded(lucroHora)}/h`;
        document.getElementById('report-lucro-hora-bruto').textContent = `${formatCurrencyRounded(lucroHoraBruto)}/h`;
        document.getElementById('report-ganho-dia').textContent = formatCurrencyRounded(ganhoPorDia);
        document.getElementById('report-ganho-dia-liquido').textContent = formatCurrencyRounded(ganhoPorDiaLiquido);
        const btnPontoEquilibrio = document.getElementById('btn-pontoEquilibrio');
        if (btnPontoEquilibrio) {
            btnPontoEquilibrio.addEventListener('click', () => openInfoModal('Ponto de Equilíbrio', INFO_CONTENT_PONTO_EQUILIBRIO));
        }

        const btnReportReceitaBruta = document.getElementById('btn-reportReceitaBruta');
        if (btnReportReceitaBruta) {
            btnReportReceitaBruta.addEventListener('click', () => openInfoModal('Faturamento Total', INFO_CONTENT_FATURAMENTO_TOTAL));
        }
        const btnReportDespesaTotal = document.getElementById('btn-reportDespesaTotal');
        if (btnReportDespesaTotal) {
            btnReportDespesaTotal.addEventListener('click', () => openInfoModal('Custo Total (Variáveis + Fixas)', INFO_CONTENT_CUSTO_TOTAL));
        }
        const btnReportGanhoBruto = document.getElementById('btn-reportGanhoBruto');
        if (btnReportGanhoBruto) {
            btnReportGanhoBruto.addEventListener('click', () => openInfoModal('Saldo após Custos Variáveis', INFO_CONTENT_SALDO_CUSTOS_VARIAVEIS));
        }
        const btnReportLucroLiquido = document.getElementById('btn-reportLucroLiquido');
        if (btnReportLucroLiquido) {
            btnReportLucroLiquido.addEventListener('click', () => openInfoModal('Resultado Líquido (Lucro/Prejuízo)', INFO_CONTENT_RESULTADO_LIQUIDO));
        }
        const btnReportTotalKm = document.getElementById('btn-reportTotalKm');
        if (btnReportTotalKm) {
            btnReportTotalKm.addEventListener('click', () => openInfoModal('Total KM Rodados', INFO_CONTENT_TOTAL_KM_RODADOS));
        }
        const btnReportCustoKm = document.getElementById('btn-reportCustoKm');
        if (btnReportCustoKm) {
            btnReportCustoKm.addEventListener('click', () => openInfoModal('Custo por KM', INFO_CONTENT_CUSTO_POR_KM));
        }
        const btnReportLucroKm = document.getElementById('btn-reportLucroKm');
        if (btnReportLucroKm) {
            btnReportLucroKm.addEventListener('click', () => openInfoModal('Lucro por KM', INFO_CONTENT_LUCRO_POR_KM));
        }
        const btnReportReceitaKm = document.getElementById('btn-reportReceitaKm');
        if (btnReportReceitaKm) {
            btnReportReceitaKm.addEventListener('click', () => openInfoModal('Receita por KM', INFO_CONTENT_RECEITA_POR_KM));
        }
        const btnReportLucroHora = document.getElementById('btn-reportLucroHora');
        if (btnReportLucroHora) {
            btnReportLucroHora.addEventListener('click', () => openInfoModal('Lucro por Hora', INFO_CONTENT_LUCRO_POR_HORA));
        }
        const btnReportReceitaHora = document.getElementById('btn-reportReceitaHora');
        if (btnReportReceitaHora) {
            btnReportReceitaHora.addEventListener('click', () => openInfoModal('Receita por Hora', INFO_CONTENT_RECEITA_POR_HORA));
        }
        const btnReportReceitaDiariaMedia = document.getElementById('btn-reportReceitaDiariaMedia');
        if (btnReportReceitaDiariaMedia) {
            btnReportReceitaDiariaMedia.addEventListener('click', () => openInfoModal('Receita Diária Média', INFO_CONTENT_RECEITA_DIARIA_MEDIA));
        }
        const btnReportLucroDiarioMedio = document.getElementById('btn-reportLucroDiarioMedio');
        if (btnReportLucroDiarioMedio) {
            btnReportLucroDiarioMedio.addEventListener('click', () => openInfoModal('Lucro Diário Médio', INFO_CONTENT_LUCRO_DIARIO_MEDIO));
        }
        const btnReportTaxaCombustivel = document.getElementById('btn-reportTaxaCombustivel');
        if (btnReportTaxaCombustivel) {
            btnReportTaxaCombustivel.addEventListener('click', () => openInfoModal('Taxa de Combustível', INFO_CONTENT_TAXA_COMBUSTIVEL));
        }
        renderWeekdayChart(weekdayPerformanceReportPeriod, weekdayPerformanceCurrentWeek);
        renderExpensePieChart(expenseBreakdown);
        renderEarningsChart(earningsBreakdown);
        setupCollapsibles();
    }
    function calculateHours(start, end) {
        if (!start || !end || start === "00:00" && end === "00:00") return 0;
        try {
            const [h1, m1] = start.split(':').map(Number);
            const [h2, m2] = end.split(':').map(Number);
            let diff = (h2 * 60 + m2) - (h1 * 60 + m1);
            if (diff < 0) { diff += 24 * 60; }
            return diff > 0 ? diff / 60 : 0;
        } catch (e) { return 0; }
    }
    function renderWeekdayChart(weekdayPerformanceReportPeriod, weekdayPerformanceCurrentWeek) {
        const container = document.getElementById('report-weekday-chart-container');
        if (!container) return;
        container.innerHTML = '<canvas></canvas>';
        const ctx = container.querySelector('canvas').getContext('2d');
        if (state.chartInstances.weekdayChart) state.chartInstances.weekdayChart.destroy();
        const labels = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']; // Reordered labels
        const orderedDays = [1, 2, 3, 4, 5, 6, 0]; // Map to d.getDay() values: Mon (1) to Sun (0)

        const chartDataReportPeriod = orderedDays.map(dayIndex => {
            const day = weekdayPerformanceReportPeriod[dayIndex];
            return day.dias > 0 ? day.lucro / day.dias : 0; 
        });

        const chartDataCurrentWeek = orderedDays.map(dayIndex => {
            const day = weekdayPerformanceCurrentWeek[dayIndex];
            return day.dias > 0 ? day.lucro / day.dias : 0; 
        });

        const primaryColor = getThemeColor('--accent-primary');
        const primaryColorTransparent = primaryColor + 'B3'; 
        const gridColor = 'rgba(112, 112, 112, 0.2)';
        const textColor = 'rgba(235, 235, 245, 0.6)';
        state.chartInstances.weekdayChart = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [
                    {
                        label: 'Média do Período', // Updated label
                        data: chartDataReportPeriod,
                        backgroundColor: primaryColorTransparent,
                        borderColor: primaryColor,
                        borderWidth: 1,
                        barPercentage: 0.9,
                        categoryPercentage: 0.8
                    },
                    {
                        label: 'Semana Atual', // Updated label
                        data: chartDataCurrentWeek,
                        backgroundColor: 'yellow',
                        borderColor: 'yellow',
                        borderWidth: 0,
                        barPercentage: 0.9,
                        categoryPercentage: 0.8,
                        barThickness: 2 // Thin line
                    }
                ]
            },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                            legend: {
                                labels: {
                                    color: getComputedStyle(document.documentElement).getPropertyValue('--text-secondary').trim()
                                }
                            }
                        },
                        scales: {
                            y: {
                                beginAtZero: true,
                                ticks: {
                                    callback: function(value, index, values) {
                                        return 'R$ ' + value.toFixed(2);
                                    },
                                    color: getComputedStyle(document.documentElement).getPropertyValue('--text-secondary').trim()
                                },
                                grid: {
                                    color: getComputedStyle(document.documentElement).getPropertyValue('--border-color').trim()
                                }
                            },
                            x: {
                                ticks: {
                                    color: getComputedStyle(document.documentElement).getPropertyValue('--text-secondary').trim()
                                },
                                grid: {
                                    color: getComputedStyle(document.documentElement).getPropertyValue('--border-color').trim()
                                }
                            }
                        }
                    }        });
    }
    function renderExpensePieChart(data) {
        const container = document.getElementById('report-expense-pie-chart-container');
        if (!container) return;
        container.innerHTML = '<canvas></canvas>';
        const ctx = container.querySelector('canvas').getContext('2d');
        if (state.chartInstances.expensePieChart) state.chartInstances.expensePieChart.destroy();
        
        const labels = Object.keys(data).filter(k => data[k] > 0);
        const chartData = Object.values(data).filter(v => v > 0);
        const total = chartData.reduce((a, b) => a + b, 0);

        const expensePalette = [
            getThemeColor('--accent-primary'), // Blue
            getThemeColor('--accent-green'),   // Green
            getThemeColor('--accent-orange'),  // Orange
            getThemeColor('--accent-red'),     // Red
            getThemeColor('--accent-indigo'),  // Indigo
            getThemeColor('--accent-teal'),    // Teal
            '#FF375F', // Pink
            '#FFD60A', // Yellow
            '#BF5AF2', // Purple
        ];
        const textColor = 'rgba(235, 235, 245, 0.6)';

        state.chartInstances.expensePieChart = new Chart(ctx, {
            type: 'doughnut', // Changed from 'pie'
            data: { 
                labels: labels, 
                datasets: [{ 
                    data: chartData, 
                    backgroundColor: expensePalette,
                    borderColor: getThemeColor('--bg-color'), // Add border for separation
                    borderWidth: 2
                }] 
            },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: {
                        color: getComputedStyle(document.documentElement).getPropertyValue('--text-secondary').trim()
                    }
                }
            }
        }
        });
    }

    function renderEarningsChart(data) {
        const container = document.getElementById('report-earnings-chart-container');
        if (!container) return;
        container.innerHTML = '<canvas></canvas>';
        const ctx = container.querySelector('canvas').getContext('2d');
        if (state.chartInstances.earningsChart) state.chartInstances.earningsChart.destroy();
        
        const labels = Object.keys(data).filter(k => data[k] > 0);
        const chartData = Object.values(data).filter(v => v > 0);
        const total = chartData.reduce((a, b) => a + b, 0);

        const earningsPalette = [
            getThemeColor('--accent-green'),
            getThemeColor('--accent-primary'),
            getThemeColor('--accent-teal'),
            getThemeColor('--accent-orange'),
            getThemeColor('--accent-indigo'),
            '#FF375F', // Pink
        ];
        const textColor = 'rgba(235, 235, 245, 0.6)';

        state.chartInstances.earningsChart = new Chart(ctx, {
            type: 'doughnut',
            data: { 
                labels: labels, 
                datasets: [{ 
                    data: chartData, 
                    backgroundColor: earningsPalette,
                    borderColor: getThemeColor('--bg-color'),
                    borderWidth: 2
                }] 
            },
            options: { 
                responsive: true, 
                maintainAspectRatio: false,
                plugins: { 
                    legend: { 
                        position: 'bottom', 
                        labels: { 
                            color: getComputedStyle(document.documentElement).getPropertyValue('--text-secondary').trim(),
                            padding: 20,
                            font: {
                                size: 14
                            }
                        } 
                    },
                    title: {
                        display: false,
                        text: 'Análise de Ganhos',
                        color: getThemeColor('--text-primary'),
                        font: {
                            size: 18,
                            weight: 'bold'
                        },
                        padding: {
                            bottom: 20
                        }
                    },
                    tooltip: {
                        callbacks: {
                            label: function(context) {
                                const label = context.label || '';
                                const value = context.raw || 0;
                                const percentage = total > 0 ? ((value / total) * 100).toFixed(1) : 0;
                                return `${label}: ${formatCurrency(value)} (${percentage}%)`;
                            }
                        }
                    }
                }
            }
        });
    }


    // ====================================================== 
    // 9. LÓGICA DO TECLADO NUMÉRICO (KEYPAD)
    // ====================================================== 
        function setupKeypadListeners() {
            keypad.grid.addEventListener('click', (e) => {
                const key = e.target.dataset.key;
                if (!key) return;
                
                const isCurrencyMode = !keypad.isMetric && !keypad.isTime;
    
                if (key === 'C') { 
                    if (isCurrencyMode && keypad.isSumMode) {
                        keypad.currentValue = "0"; // Limpa apenas a entrada atual no modo de soma
                    } else {
                        keypad.currentValue = "0"; // Limpa tudo no modo de substituição
                    }
                                        } else if (key === 'add') {
                                            if (isCurrencyMode) {
                                                const currentInputVal = (parseInt(keypad.currentValue, 10) || 0); // Já está em centavos
                                                if (!keypad.isSumMode) { // Primeira vez que o '+' é pressionado
                                                    keypad.sumValues.push(Math.round(keypad.originalValue * 100)); // originalValue convertido para centavos
                                                    keypad.isSumMode = true;
                                                }
                                                if (currentInputVal > 0) {
                                                    keypad.sumValues.push(currentInputVal);
                                                    showNotification(`${formatCurrency(currentInputVal / 100)} adicionado.`, 'info'); // Exibe formatado
                                                }
                                                keypad.currentValue = "0"; // Limpa a entrada para o próximo valor
                                            }
                                        } else if (!isNaN(parseInt(key))) { 
                                            if (keypad.isTime) {
                                                if (keypad.currentValue === "0") keypad.currentValue = "";
                                                let tempValue = keypad.currentValue + key;
                                                if (tempValue.length > 4) tempValue = tempValue.slice(-4);
                                                keypad.currentValue = tempValue;
                                            } else if (keypad.isMetric) {
                                                if (keypad.currentValue === "0" && key !== '0' && !keypad.currentValue.includes('.')) keypad.currentValue = key;
                                                else keypad.currentValue += key;
                                            } else { 
                                                // Modo Moeda: Tratar como centavos
                                                if (keypad.currentValue === "0" && key !== "0") {
                                                    keypad.currentValue = key;
                                                } else if (keypad.currentValue !== "0") {
                                                    keypad.currentValue += key;
                                                }
                                                // Limitar a 10 dígitos para evitar números muito grandes
                                                if (keypad.currentValue.length > 10) {
                                                    keypad.currentValue = keypad.currentValue.slice(-10);
                                                }
                                            }
                                        }
                                        updateKeypadDisplay();
                                    });
                            
                                    keypad.btnConfirm.addEventListener('click', () => {
                                        let finalValue;
                                        if (keypad.isSumMode) {
                                            const lastValue = (parseInt(keypad.currentValue, 10) || 0); // Valor em centavos
                                            if (lastValue > 0) keypad.sumValues.push(lastValue);
                                            finalValue = keypad.sumValues.reduce((a, b) => a + b, 0) / 100; // Divide por 100 para obter o valor em reais
                                        } else if (keypad.isMetric) {
                                            finalValue = parseFloat(keypad.currentValue) || 0;
                                        } else if (keypad.isTime) {
                                            const val = keypad.currentValue.padStart(4, '0');
                                            const h = val.substring(0, 2); const m = val.substring(2, 4);
                                            if (parseInt(h, 10) > 23 || parseInt(m, 10) > 59) {
                                                showNotification('Hora inválida (00:00 a 23:59).', 'error'); return; 
                                            }
                                            finalValue = `${h}:${m}`;
                                        } else {
                                            // Modo de substituição para moeda
                                            finalValue = (parseInt(keypad.currentValue, 10) || 0) / 100;
                                            console.log("CONFIRM button pressed (Replace Mode): keypad.currentValue (cents) =", (parseInt(keypad.currentValue, 10) || 0));
                                            console.log("CONFIRM button pressed (Replace Mode): finalValue =", finalValue);
                                        }
                                        if (keypad.saveCallback) keypad.saveCallback(finalValue);
                                        closeKeypad();
                                    });        keypad.btnCancel.addEventListener('click', () => { closeKeypad(); });
                                }            function openKeypad(initialValue, isMetric = false, isTime = false, saveCallback, allowSumMode = false) {
                console.log("openKeypad: Valor de keypad.modal antes da verificação:", keypad.modal);
                            if (!keypad.modal) {
                                console.error("Erro interno: Teclado não disponível.", "error");
                                return;
                            }
                    
                                                                keypad.isMetric = isMetric; keypad.isTime = isTime; keypad.saveCallback = saveCallback;
                    
                                                                console.log("openKeypad: initialValue =", initialValue);
                    
                                                                keypad.originalValue = parseFloat(initialValue || 0); 
                    
                                                                console.log("openKeypad: keypad.originalValue =", keypad.originalValue);
                    
                                                                
                    
                                                                const normalDisplay = document.getElementById('keypad-display');
                    
                                                                const timeDisplay = document.getElementById('keypad-display-time');
                    
                                                                const addBtn = document.getElementById('keypad-add-btn');
                    
                                                                let sumDisplay = document.getElementById('keypad-sum-display');
                    
                                                                if (!sumDisplay) {
                    
                                                                    sumDisplay = document.createElement('div');
                    
                                                                                sumDisplay.id = 'keypad-sum-display';
                    
                                                                                sumDisplay.style.cssText = 'font-size: 20px; color: var(--text-secondary); text-align: right; margin-bottom: 5px;';
                    
                                                                                console.log("openKeypad: Valor de keypad.modal antes de insertBefore:", keypad.modal);
                    
                                                                                console.log("keypad.modal.innerHTML:", keypad.modal.innerHTML);
                    
                                                                                console.log("Resultado de querySelector('.keypad-container'):", keypad.modal.querySelector('.keypad-container'));
                    
                                                                                keypad.modal.querySelector('.keypad-container').insertBefore(sumDisplay, normalDisplay);        }
                    
                                                    
                    
                                                            if (isTime) {
                    
                                                                keypad.currentValue = (initialValue || "00:00").replace(':', '');
                    
                                                                normalDisplay.style.display = 'none'; timeDisplay.style.display = 'flex';
                    
                                                                addBtn.style.display = 'none'; sumDisplay.style.display = 'none'; 
                    
                                                                keypad.isSumMode = false;
                    
                                                                keypad.sumValues = [];
                    
                                                            } else if (isMetric) {
                    
                                                                keypad.currentValue = String(initialValue || "0");
                    
                                                                normalDisplay.style.display = 'block'; timeDisplay.style.display = 'none';
                    
                                                                addBtn.style.display = 'none'; sumDisplay.style.display = 'none'; 
                    
                                                                keypad.isSumMode = false;
                    
                                                                keypad.sumValues = [];
                    
                                                            } else { 
                    
                                                                // Modo Moeda
                    
                                                                            keypad.isSumMode = false; // Começa em modo de substituição
                    
                                                                            keypad.sumValues = []; 
                    
                                                                            keypad.currentValue = "0"; // Inicializa com "0" para nova entrada
                    
                                                                            normalDisplay.style.display = 'block'; timeDisplay.style.display = 'none';
                    
                                                                            addBtn.style.display = 'block'; // Botão '+' visível
                    
                                                                            sumDisplay.style.display = 'block'; // Display de soma visível
                    
                                                            }        updateKeypadDisplay();
        keypad.modal.classList.add('show');
    }
    function closeKeypad() {
        keypad.modal.classList.remove('show');
        keypad.currentValue = "0"; keypad.saveCallback = null; 
        keypad.isSumMode = false; keypad.sumValues = [];
        
        const sumDisplay = document.getElementById('keypad-sum-display');
        if (sumDisplay) sumDisplay.style.display = 'none';
        
        const addBtn = document.getElementById('keypad-add-btn');
        if (addBtn) addBtn.style.display = 'none';
    }
    function updateKeypadDisplay() {
        const sumDisplay = document.getElementById('keypad-sum-display');
        if (keypad.isTime) {
            const h = keypad.currentValue.padStart(4, '0').substring(0, 2);
            const m = keypad.currentValue.padStart(4, '0').substring(2, 4);
            document.getElementById('keypad-time-h').textContent = h;
            document.getElementById('keypad-time-m').textContent = m;
            if (sumDisplay) sumDisplay.style.display = 'none';
        } else if (keypad.isMetric) {
            keypad.display.textContent = keypad.currentValue;
            if (sumDisplay) sumDisplay.style.display = 'none';
        } else { 
            const currentInputVal = (parseInt(keypad.currentValue, 10) || 0) / 100;
            keypad.display.textContent = formatCurrency(currentInputVal); // Changed to formatCurrency
            
            if (keypad.isSumMode && sumDisplay) {
                const runningTotal = keypad.sumValues.reduce((a, b) => a + b, 0) + (parseInt(keypad.currentValue, 10) || 0); // runningTotal em centavos
                sumDisplay.textContent = `Total: ${formatCurrency(runningTotal / 100)}`; // Changed to formatCurrency
                sumDisplay.style.display = 'block'; 
            } else if (!keypad.isSumMode && sumDisplay) { // Modo de substituição
                sumDisplay.textContent = `Total: ${formatCurrency(keypad.originalValue)}`; // Changed to formatCurrency
                sumDisplay.style.display = 'block';
            } else if (sumDisplay) {
                sumDisplay.style.display = 'none'; 
            }
        }
    }

    // ====================================================== 
    // 10. FUNÇÕES UTILITÁRIAS, SWIPE E ACTION SHEET
    // ====================================================== 
    
    function getThemeColor(variableName) {
        try { return getComputedStyle(document.documentElement).getPropertyValue(variableName).trim(); } 
        catch (e) { return '#EBEBF599'; }
    }
    function formatCurrency(value) {
        if (isNaN(value)) value = 0;
        return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    }
    function formatCurrencyRounded(value) {
        if (isNaN(value)) value = 0;
        return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0, minimumFractionDigits: 0 });
    }
    function showNotification(message, type = 'info') {
        notification.textContent = message;
        notification.className = `notification show ${type}`;
        setTimeout(() => { notification.className = 'notification'; }, 3000);
    }
    
    function setupExpenseItemListeners(item, expenseId, formElements) {
        const contentWrapper = item.querySelector('.swipe-content-wrapper');
        const entryInfo = item.querySelector('.entry-info');
        
        item.querySelector('.swipe-btn-edit').addEventListener('click', (e) => {
            e.stopPropagation();
            closeActiveSwipeItem();
            populateFormForEdit(expenseId, formElements);
        });
        
        item.querySelector('.swipe-btn-delete').addEventListener('click', (e) => {
            e.stopPropagation();
            closeActiveSwipeItem();
            if (confirm(`Tem certeza que deseja excluir esta despesa?`)) {
                deleteFixedExpense(expenseId);
            }
        });

        entryInfo.addEventListener('click', () => {
            if (!contentWrapper.classList.contains('is-swiped')) {
                const details = item.querySelector('.expense-details');
                details.classList.toggle('collapsed');
            } else {
                closeActiveSwipeItem();
            }
        });

        let touchStartX = 0, touchCurrentX = 0, touchStartTime = 0;
        let isSwiping = false;
        const swipeThreshold = 50; 
        const maxSwipePx = 120; // Reduzido de 160

        item.addEventListener('touchstart', (e) => {
            if (e.target.closest('.btn-drag-handle')) return;
            touchStartX = e.touches[0].clientX;
            touchStartTime = Date.now();
            isSwiping = false; 
            contentWrapper.style.transition = 'none';
            if (state.activeSwipeItem && state.activeSwipeItem !== contentWrapper) {
                closeActiveSwipeItem();
            }
        }, { passive: true });

        item.addEventListener('touchmove', (e) => {
            touchCurrentX = e.touches[0].clientX;
            let diffX = touchCurrentX - touchStartX;
            if (Math.abs(diffX) > 10) isSwiping = true;
            if (isSwiping) {
                if (diffX > 0) diffX = 0; 
                if (diffX < -maxSwipePx) diffX = -maxSwipePx;
                contentWrapper.style.transform = `translateX(${diffX}px)`;
            }
        }, { passive: true });

        item.addEventListener('touchend', (e) => {
            if (!isSwiping) {
                contentWrapper.style.transition = 'transform 0.3s ease-out';
                return; 
            }
            const diffX = touchCurrentX - touchStartX;
            const swipeDuration = Date.now() - touchStartTime;
            const didSwipeOpen = (diffX < -swipeThreshold) || (diffX < -20 && swipeDuration < 250);
            contentWrapper.style.transition = 'transform 0.3s ease-out';
            if (didSwipeOpen) {
                contentWrapper.style.transform = `translateX(-${maxSwipePx}px)`;
                contentWrapper.classList.add('is-swiped');
                state.activeSwipeItem = contentWrapper;
            } else {
                contentWrapper.style.transform = 'translateX(0px)';
                contentWrapper.classList.remove('is-swiped');
                state.activeSwipeItem = null;
            }
        });
    }

    function closeActiveSwipeItem() {
        if (state.activeSwipeItem) {
            state.activeSwipeItem.style.transform = 'translateX(0px)';
            state.activeSwipeItem.classList.remove('is-swiped');
            state.activeSwipeItem = null;
        }
    }

    function openActionSheet(expenseId, formElements) {
        state.currentActionExpenseId = expenseId;
        actionSheet.formElements = formElements;
        if(actionSheet.modal) actionSheet.modal.classList.add('show');
    }

    function closeActionSheet() {
        state.currentActionExpenseId = null;
        if(actionSheet.modal) actionSheet.modal.classList.remove('show');
    }

    function setupActionSheetListeners() {
        if (!actionSheet.modal) return;
        actionSheet.backdrop.onclick = closeActionSheet;
        actionSheet.btnCancel.onclick = closeActionSheet;
        actionSheet.btnEdit.onclick = () => {
            if (state.currentActionExpenseId && actionSheet.formElements) {
                populateFormForEdit(state.currentActionExpenseId, actionSheet.formElements);
                closeActionSheet();
            }
        };
        actionSheet.btnDelete.onclick = () => {
            if (state.currentActionExpenseId) {
                if (confirm(`Tem certeza que deseja excluir esta despesa?`)) {
                    deleteFixedExpense(state.currentActionExpenseId);
                }
                closeActionSheet();
            }
        };
    }
    
    function setupCollapsibles() {
        const collapsibleHeaders = document.querySelectorAll('.collapsible-header');
        collapsibleHeaders.forEach(header => {
            header.addEventListener('click', toggleCollapsible);
        });
    }

    function toggleCollapsible(event) {
        const header = event.currentTarget;
        const content = header.nextElementSibling;

        if (content && content.classList.contains('collapsible-content')) {
            header.classList.toggle('collapsed');
            content.classList.toggle('collapsed');
        }
    }

}); // <-- Fechamento do DOMContentLoaded
// ARQUIVO: app.js
// ====================================================== 
// APP.JS - LÓGICA DO DIREÇÃO CERTA PWA (Refatorado)
// ====================================================== 

const formatDateForButton = (dateString) => {
    if (!dateString) return "--/--/----";
    const [year, month, day] = dateString.split('-');
    return `${day}/${month}/${year}`;
};

function openShareModal() {
    const modal = document.getElementById('share-modal');
    if (modal) {
        modal.classList.add('show');
        document.getElementById('share-modal-close').onclick = () => {
            modal.classList.remove('show');
        };

        const qrContainer = document.getElementById('qrcode');
        if (qrContainer && qrContainer.innerHTML === '') {
            new QRCode(qrContainer, {
                text: "https://appomotorista.web.app/",
                width: 200,
                height: 200,
                colorDark: "#000000",
                colorLight: "#ffffff",
                correctLevel: QRCode.CorrectLevel.H
            });
        }
    }
}

// Função updateSmartSummary movida para dentro do DOMContentLoaded para ter acesso ao 'state'

const formatDateToDDMMYY = (dateString) => {
    if (!dateString) return "--/--/----";
    const date = new Date(dateString + 'T00:00:00');
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = String(date.getFullYear());
    return `${day}/${month}/${year}`;
};

document.addEventListener('DOMContentLoaded', () => {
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
    auth.onAuthStateChanged(async user => {
        const loadingOverlay = document.getElementById('loading-overlay');
        if (loadingOverlay) loadingOverlay.classList.remove('hidden');

        if (user) {
            state.userUid = user.uid;
            authContainer.style.display = 'none';
            // mapContent.style.display = 'block'; // Delay showing content
            await loadData(); // Aguarda o carregamento dos dados
            init(); // Inicia a aplicação principal APÓS o carregamento
            appContent.style.display = 'block'; // Show content after init
        } else {
            // O usuário está desconectado, limpa o timestamp.
            localStorage.removeItem('loginTimestamp');

            state.userUid = null;
            authContainer.style.display = 'flex'; // Use flex to match CSS class
            appContent.style.display = 'none';
            state.entries = {};
            state.despesasFixas = [];
            state.paidExpenses = {};

            const openHomeManualFromAuthBtn = document.getElementById('open-home-manual-from-auth');
            const manualContentSection = document.getElementById('manual-content-section');
            if (openHomeManualFromAuthBtn && manualContentSection) {
                openHomeManualFromAuthBtn.addEventListener('click', () => {
                    // Toggle class hidden instead of style.display
                    if (manualContentSection.classList.contains('hidden') || manualContentSection.style.display === 'none') {
                        manualContentSection.style.display = 'block'; // Keep mixed for compatibility or switch to class
                        manualContentSection.classList.remove('hidden');
                        openHomeManualFromAuthBtn.textContent = 'Fechar Manual';
                    } else {
                        manualContentSection.style.display = 'none';
                        manualContentSection.classList.add('hidden');
                        openHomeManualFromAuthBtn.textContent = 'Manual Simplificado';
                    }
                });
            }
        }

        if (loadingOverlay) loadingOverlay.classList.add('hidden');
    });

    // --- Google Login Button Listener ---
    if (googleLoginBtn) {
        googleLoginBtn.addEventListener('click', async () => {
            const provider = new firebase.auth.GoogleAuthProvider();
            try {
                await auth.signInWithPopup(provider);
                localStorage.setItem('loginTimestamp', new Date().getTime());
            } catch (error) {
                console.error("Erro no login com Google:", error);
                showNotification("Erro ao fazer login com Google.", "error");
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
        <p>A Meta Diária representa o faturamento bruto que você precisa alcançar por dia para atingir sua Meta de Ganhos Líquidos mensal, considerando suas despesas fixas diárias e a margem de lucro por KM.</p>
        <p><strong>Fórmula Simplificada:</strong></p>
        <div class="formula">
            <code class="code-block">(Meta Líquida Diária + Despesas Fixas Diárias) / Margem de Lucro por KM</code>
        </div>
        <p>Esta meta ajuda a visualizar o objetivo diário necessário para cobrir custos e alcançar o lucro desejado.</p>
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
                                const notification = document.getElementById('notification');
                                notification.innerHTML = 'Nova versão disponível! <button id="reload-button" class="btn-notification">Recarregar</button>';
                                notification.classList.add('show', 'info');
                                document.getElementById('reload-button').addEventListener('click', () => {
                                    newWorker.postMessage({ action: 'skipWaiting' });
                                    window.location.reload();
                                });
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
        else if (pageId === 'semana') template = document.getElementById('template-semana').content.cloneNode(true);
        else if (pageId === 'mes') template = document.getElementById('template-mes').content.cloneNode(true);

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
                    day: '2-digit', // Use '2-digit' for leading zero
                    month: 'long',
                    year: 'numeric'
                };
                let formattedDate = new Intl.DateTimeFormat('pt-BR', options).format(date);

                // Capitalize the first letter of the weekday and remove the comma
                formattedDate = formattedDate.charAt(0).toUpperCase() + formattedDate.slice(1);
                formattedDate = formattedDate.replace(',', ''); // Remove the comma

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
        else if (pageId === 'semana') renderWeekSummary();
        else if (pageId === 'mes') renderMonthSummary();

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
        navigate(state.currentPage, true);
    }

    async function loadFixedExpenses() {
        if (!state.userUid) { return; }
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
        const netGoal = (settings.goal || 0) / workingDays;
        let totalMonthlyFixedExpenses = 0;
        const today = new Date(state.currentDate + 'T00:00:00');
        const currentMonth = today.getMonth();
        const currentYear = today.getFullYear();

        state.despesasFixas.forEach(desp => {
            const startDate = new Date(desp.dataInicio + 'T00:00:00');
            if (desp.tipo === 'recorrente') {
                if (startDate <= today) {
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

        const dailyFixedExpenses = totalMonthlyFixedExpenses / workingDays;
        const fuelEfficiency = settings.fuelEfficiency || 1;
        const fuelCostPerKm = (settings.fuelPrice || 0) / fuelEfficiency;
        const pricePerKm = settings.pricePerKm || 0;
        let grossGoal = 0;
        const profitMargin = 1 - (fuelCostPerKm / pricePerKm);
        if (pricePerKm > 0 && profitMargin > 0) {
            grossGoal = (netGoal + dailyFixedExpenses) / profitMargin;
        }
        const valMetaDiaria = document.getElementById('val-metaDiaria');
        if (valMetaDiaria) {
            valMetaDiaria.textContent = formatCurrency(grossGoal);
            valMetaDiaria.classList.toggle('danger', grossGoal <= 0 && pricePerKm > 0);
            valMetaDiaria.classList.toggle('success', !(grossGoal <= 0 && pricePerKm > 0));
        }

        const fixedFoodExpense = 25;
        let estimatedKmForGoal = 0;
        const netProfitPerKm = pricePerKm - fuelCostPerKm;
        if (netProfitPerKm > 0) {
            estimatedKmForGoal = (netGoal + fixedFoodExpense + dailyFixedExpenses) / netProfitPerKm;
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
                            updateSmartSummary(entry); // Atualiza o resumo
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
        updateSmartSummary(entry); // Chama atualização ao carregar

        // REMOVIDO: setupCollapsibles(); 
        // Esta função já é chamada no navigate(), chamá-la aqui duplica os listeners e quebra o comportamento de toggle.
    }

    function renderDailyHero(entry) {
        const totalGanhos = Object.keys(entry).filter(k => k.startsWith('ganhos')).reduce((acc, key) => acc + entry[key], 0);
        const despesaKeys = ['gasolina', 'gnv', 'eletroposto', 'alimentacao', 'pedagio', 'manutencao'];
        const totalDespesas = despesaKeys.reduce((acc, key) => acc + (entry[key] || 0), 0);
        const saldoDiario = totalGanhos - totalDespesas;
        const kmRodados = (entry.kmFinal || 0) - (entry.kmInicial || 0);
        const horasTrabalhadas = calculateHours(entry.horaInicial, entry.horaFinal);

        const heroSaldoDiaEl = document.getElementById('hero-saldo-dia');
        const heroReceitaDiaEl = document.getElementById('hero-receita-dia');
        const heroDespesaDiaEl = document.getElementById('hero-despesa-dia');
        const heroKmDiaEl = document.getElementById('hero-km-dia');
        const heroHorasDiaEl = document.getElementById('hero-horas-dia');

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
        if (heroHorasDiaEl) {
            const horasInt = Math.floor(horasTrabalhadas);
            const minutos = Math.round((horasTrabalhadas - horasInt) * 60);
            const minutosFormatados = minutos.toString().padStart(2, '0');
            heroHorasDiaEl.textContent = `${horasInt}:${minutosFormatados}h`;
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
        const summaryTextEl = document.getElementById('week-smart-summary-text');
        const navDisplayEl = document.getElementById('current-week-display');
        const prevBtn = document.getElementById('prev-week-btn');
        const nextBtn = document.getElementById('next-week-btn');
        const weekDatePicker = document.getElementById('week-date-picker');

        if (!listEl) return;

        // Inicializa offset se não existir
        if (typeof state.weekOffset === 'undefined') state.weekOffset = 0;

        // Setup Navegação (handlers idempotentes)
        if (prevBtn) prevBtn.onclick = () => { state.weekOffset--; renderWeekSummary(); };
        if (nextBtn) nextBtn.onclick = () => { state.weekOffset++; renderWeekSummary(); };

        // Setup Date Picker Semanal
        if (navDisplayEl && weekDatePicker) {
            navDisplayEl.onclick = () => {
                // Abre o picker
                if (weekDatePicker.showPicker) {
                    weekDatePicker.showPicker();
                } else {
                    weekDatePicker.focus();
                    weekDatePicker.click();
                }
            };

            weekDatePicker.onchange = (e) => {
                if (e.target.value) {
                    const selectedDate = new Date(e.target.value);
                    const currentDate = new Date();

                    // Normalizar para garantir cálculo correto de semanas
                    // Ajustar para segunda-feira da semana selecionada vs segunda-feira da semana atual
                    const getMonday = (d) => {
                        const day = d.getDay();
                        const diff = d.getDate() - day + (day == 0 ? -6 : 1);
                        return new Date(d.setDate(diff)).setHours(0, 0, 0, 0);
                    }

                    const currentMonday = getMonday(new Date(currentDate));
                    const selectedMonday = getMonday(new Date(selectedDate));

                    // Diferença em semanas
                    const diffTime = selectedMonday - currentMonday;
                    const diffWeeks = Math.round(diffTime / (1000 * 60 * 60 * 24 * 7));

                    state.weekOffset = diffWeeks;
                    renderWeekSummary();
                }
            };
        }

        listEl.innerHTML = '';
        listEl.className = 'timeline-list'; // Força a classe de timeline

        // Data base: hoje + offset semanas
        const baseDate = new Date();
        baseDate.setDate(baseDate.getDate() + (state.weekOffset * 7));

        // Calcular início da semana (Segunda-feira)
        const dayOfWeek = baseDate.getDay(); // 0 (Dom) - 6 (Sab)
        const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
        const startOfWeek = new Date(baseDate);
        startOfWeek.setDate(baseDate.getDate() - diffToMonday);
        startOfWeek.setHours(0, 0, 0, 0);

        const endOfWeek = new Date(startOfWeek);
        endOfWeek.setDate(startOfWeek.getDate() + 6);

        // Atualizar display da data
        const formatWeekRange = (start, end) => {
            const optionsDay = { day: '2-digit' };
            const optionsMonth = { month: 'long' };

            const startDay = start.toLocaleDateString('pt-BR', optionsDay);
            const endDay = end.toLocaleDateString('pt-BR', optionsDay);
            const startMonth = start.toLocaleDateString('pt-BR', optionsMonth);
            const endMonth = end.toLocaleDateString('pt-BR', optionsMonth);

            if (startMonth === endMonth) {
                return `${startDay} - ${endDay} ${startMonth}`;
            } else {
                return `${startDay} - ${endDay} ${startMonth}/${endMonth}`;
            }
        };

        if (navDisplayEl) navDisplayEl.textContent = formatWeekRange(startOfWeek, endOfWeek);

        const weekdays = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

        // Variáveis de Acumulação Semanal
        let somaReceita = 0;
        let somaDespesasVar = 0;
        let somaDespesasAlimComb = 0; // Alimentação + Combustível
        let somaKm = 0;
        let somaHoras = 0;
        let diasTrabalhados = 0; // Dias com receita ou despesa registrada no app (atividade)

        // Loop de 0 (Segunda) a 6 (Domingo)
        for (let i = 0; i < 7; i++) {
            const day = new Date(startOfWeek);
            day.setDate(startOfWeek.getDate() + i);
            const dateString = day.toISOString().split('T')[0];
            const entry = state.entries[dateString];

            // Coletar dados do dia
            const receitaDia = entry ? Object.keys(entry).filter(k => k.startsWith('ganhos')).reduce((acc, key) => acc + entry[key], 0) : 0;

            const despesaKeys = ['gasolina', 'gnv', 'eletroposto', 'alimentacao', 'pedagio', 'manutencao'];
            const despesaDia = entry ? despesaKeys.reduce((acc, key) => acc + (entry[key] || 0), 0) : 0;

            const alimCombDia = entry ? (
                (entry['gasolina'] || 0) +
                (entry['gnv'] || 0) +
                (entry['eletroposto'] || 0) +
                (entry['alimentacao'] || 0)
            ) : 0;

            const kmDia = entry ? ((entry.kmFinal || 0) - (entry.kmInicial || 0)) : 0;
            const horasDia = (entry && entry.horaInicial && entry.horaFinal) ? calculateHours(entry.horaInicial, entry.horaFinal) : 0;

            // Acumular
            somaReceita += receitaDia;
            somaDespesasVar += despesaDia;
            somaDespesasAlimComb += alimCombDia;
            somaKm += Math.max(0, kmDia);
            somaHoras += horasDia;

            if (receitaDia > 0 || despesaDia > 0 || kmDia > 0) {
                diasTrabalhados++;
            }

            // Renderizar Timeline (Novo Layout)
            // Usando DIV, mas vamos manter a classe 'timeline-item'
            // O container pai já deve ter a classe 'timeline-list' (ajustar no render) ou mudamos o listEl.className

            const li = document.createElement('div');
            li.className = 'timeline-item';

            // Cálculos Locais
            const lucroDia = receitaDia - despesaDia;
            const fullDate = day.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
            const dayName = weekdays[i];

            // Ícone do timeline baseado em presença de dados
            // Se houver dados: check ou clock preenchido? Vamos usar clock por enquanto
            const hasData = (receitaDia > 0 || despesaDia > 0 || kmDia > 0);

            let cardContent = '';
            if (hasData) {
                cardContent = `
                   <div class="timeline-row">
                            <span class="timeline-label">Recebimentos</span>
                            <div class="timeline-dots"></div>
                            <span class="timeline-value success">${formatCurrencyRounded(receitaDia)}</span>
                        </div>
                        <div class="timeline-row">
                            <span class="timeline-label">Despesas</span>
                            <div class="timeline-dots"></div>
                            <span class="timeline-value danger">${formatCurrencyRounded(despesaDia)}</span>
                        </div>
                         ${kmDia > 0 || horasDia > 0 ? `
                        <div class="timeline-row" style="margin-top: 8px; justify-content: flex-start; gap: 15px;">
                             ${kmDia > 0 ? `<span class="metric-km" style="font-size: 13px; font-weight: 600;">KM: ${Math.max(0, kmDia).toFixed(0)}</span>` : ''}
                             ${horasDia > 0 ? `<span class="metric-time" style="font-size: 13px; font-weight: 600; margin-left: auto;">${formatHours(horasDia)}</span>` : ''}
                        </div>
                        ` : ''}
                `;
            } else {
                cardContent = `
                    <div style="text-align: center; color: var(--text-secondary); height: 20px;">
                        <span>Folga 😴</span>
                    </div>
                `;
            }

            li.innerHTML = `
                <div class="timeline-left">
                    <div class="timeline-icon">
                        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                        </svg>
                    </div>
                    <div class="timeline-line"></div>
                </div>
                <div class="timeline-content">
                    <div class="timeline-header">
                        <div class="timeline-date-group">
                            <span class="timeline-date-small">${fullDate}</span>
                            <span class="timeline-day-name">${dayName}</span>
                        </div>
                        <span class="timeline-profit ${hasData ? (lucroDia >= 0 ? 'info' : 'danger') : ''}" style="color: ${!hasData ? 'var(--text-secondary)' : ''}">
                            ${hasData ? formatCurrencyRounded(lucroDia) : '-'}
                        </span>
                    </div>

                    <div class="timeline-card" onclick="editDay('${dateString}')" style="${!hasData ? 'background-color: rgba(255,255,255,0.03); border: 1px dashed var(--border-color); box-shadow: none;' : ''}">
                        <div class="timeline-card-title">${hasData ? '' : ''}</div>
                        ${cardContent}
                    </div>
                </div>
            `;

            // Função auxiliar para editar (precisa ser global ou anexada)
            // Como estamos dentro do módulo, vamos usar event listener no click do card
            li.querySelector('.timeline-card').onclick = () => {
                state.currentDate = dateString;
                renderDiario();
                navigate('diario');
            };


            // Helper function for hours formatting (replicating logic if needed or assuming formatHours exists/create it)
            function formatHours(decimalHours) {
                const h = Math.floor(decimalHours);
                const m = Math.round((decimalHours - h) * 60);
                return `${h}:${m.toString().padStart(2, '0')}h`;
            }



            listEl.appendChild(li);
        }

        // --- CÁLCULOS DO SMART SUMMARY SEMANAL ---

        // 1. Despesas Fixas Proporcionais
        // Total Mensal
        const totalMonthlyFixedExpenses = state.despesasFixas.reduce((sum, item) => sum + item.valor, 0);
        // Meta de dias trabalhados (config)
        const targetWorkingDays = state.settings.workingDays || 21;
        // Custo Fixo por Dia de Trabalho
        const dailyFixedCost = totalMonthlyFixedExpenses / targetWorkingDays;
        // Custo Fixo "Gasto" na Semana (baseado nos dias realmente trabalhados)
        const weeklyFixedCost = dailyFixedCost * diasTrabalhados;

        // 2. Lucro Líquido Real Semanal
        // Lucro = Receita - DespesaVariavel - CustoFixoSemanal
        const weeklyNetProfit = somaReceita - somaDespesasVar - weeklyFixedCost;

        // 3. Custos Operacionais Totais da Semana (Var + Fix)
        const weeklyTotalCost = somaDespesasVar + weeklyFixedCost;

        // 4. Médias
        const divisorMedia = diasTrabalhados > 0 ? diasTrabalhados : 1;
        const avgLucroDia = weeklyNetProfit / divisorMedia;
        const avgReceitaDia = somaReceita / divisorMedia;
        const avgDespesaTotalDia = weeklyTotalCost / divisorMedia; // Gasto por dia somando despesas cadastradas
        const avgAlimCombDia = somaDespesasAlimComb / divisorMedia;
        const avgKmDia = somaKm / divisorMedia;

        // 5. Eficiência
        const lucroPorHora = somaHoras > 0 ? (weeklyNetProfit / somaHoras) : 0;
        const ganhoPorKm = somaKm > 0 ? (somaReceita / somaKm) : 0; // Mantendo padrão Receita/KM
        const retornoPorReal = weeklyTotalCost > 0 ? (somaReceita / weeklyTotalCost) : somaReceita;

        // 6. Projeção Mensal baseada na eficiência semanal
        const projectedMonthlyNetSalary = avgLucroDia * targetWorkingDays;
        // Meta Bruta Estimada
        const projectedMonthlyGross = avgReceitaDia * targetWorkingDays;

        // Formatação
        const fmt = (v) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

        const smartSummaryCard = document.getElementById('week-smart-summary-card');
        const analyticsSection = document.getElementById('week-analytics-section');
        const legend = document.querySelector('.week-summary-legend');

        if (summaryTextEl) {
            if (diasTrabalhados === 0) {
                // --- EMPTY STATE ---
                // Hide Summary Card, Analytics, Legend
                if (smartSummaryCard) smartSummaryCard.style.display = 'none';
                if (analyticsSection) analyticsSection.style.display = 'none';
                if (legend) legend.style.display = 'none';

                // Set Empty Message in Timeline List
                listEl.innerHTML = `
                    <div class="empty-state-card" style="text-align: center; padding: 40px 20px; color: var(--text-secondary); background: var(--card-color); border-radius: 12px; border: 1px solid var(--border-color); margin-top: 20px;">
                        <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom: 15px; opacity: 0.5;">
                            <rect width="18" height="18" x="3" y="4" rx="2" ry="2"/>
                            <line x1="16" x2="16" y1="2" y2="6"/>
                            <line x1="8" x2="8" y1="2" y2="6"/>
                            <line x1="3" x2="21" y1="10" y2="10"/>
                        </svg>
                        <h3 style="font-size: 16px; margin-bottom: 5px; color: var(--text-primary);">Sem dados nesta semana</h3>
                        <p style="font-size: 13px;">Ainda não há registros preenchidos para este período.</p>
                    </div>
                `;

            } else {
                // --- HAS DATA ---
                // Show Summary Card, Analytics, Legend (Restore CSS default)
                if (smartSummaryCard) smartSummaryCard.style.display = '';
                if (analyticsSection) analyticsSection.style.display = '';
                if (legend) legend.style.display = '';

                summaryTextEl.innerHTML = `
                    Seu desempenho financeiro da semana resultou em um Lucro Líquido de <strong class="info">${fmt(weeklyNetProfit)}</strong>, alcançado a partir de um Faturamento de <strong class="success">${fmt(somaReceita)}</strong> e Custos Operacionais de <strong class="danger">${fmt(weeklyTotalCost)}</strong>.<br><br>
                    
                    Em média, você lucrou <strong class="info">${fmt(avgLucroDia)}</strong> por dia de trabalho, com gastos operacionais diários de <strong class="danger">${fmt(avgDespesaTotalDia)}</strong> (sendo <strong class="danger">${fmt(avgAlimCombDia)}</strong> com Combustível/Alimentação).<br><br>
                    
                    Foram rodados <strong>${somaKm.toFixed(1)} km</strong> (média de <strong>${avgKmDia.toFixed(1)} km/dia</strong>). Os indicadores de eficiência registraram ganhos de <strong class="metric-time">${fmt(lucroPorHora)}</strong> por hora e <strong class="metric-km">${fmt(ganhoPorKm)}</strong> por quilômetro.<br><br>
                    
                    O Retorno Líquido (real) foi de <strong class="info">${fmt(retornoPorReal)}</strong> por real gasto.<br><br>
                    
                    Com base no ritmo desta semana, a projeção é que a Meta Mensal (em ${targetWorkingDays} dias) atinja <strong class="success">${fmt(projectedMonthlyGross)}</strong>, resultando em um Salário Líquido Estimado de <strong class="info">${fmt(projectedMonthlyNetSalary)}</strong>.
                 `;

                // --- CLT COMPARISON CARD ---
                // Sempre exibir se houver horas trabalhadas, para mostrar análise
                if (somaHoras > 0) {
                    const isBelowThreshold = lucroPorHora < 20;
                    const statusClass = isBelowThreshold ? 'warning' : 'success';
                    const icon = isBelowThreshold
                        ? '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>' // Alert
                        : '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>'; // Check

                    const title = isBelowThreshold ? 'Atenção ao Desempenho' : 'Desempenho Saudável';
                    const message = isBelowThreshold
                        ? `O seu desempenho está <strong>abaixo de um funcionário CLT de salário mínimo</strong> (ref. R$ 20/h com benefícios) e sem os mesmos direitos.`
                        : `O seu desempenho está <strong>acima de um funcionário CLT de salário mínimo</strong> (ref. R$ 20/h com benefícios), compensando os custos e riscos.`;

                    const cltCard = document.createElement('div');
                    cltCard.className = `clt-card ${statusClass}`;
                    cltCard.id = 'clt-comparison-card';
                    cltCard.innerHTML = `
                        <div class="clt-card-header">
                            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                ${icon}
                            </svg>
                            <span>${title}</span>
                        </div>
                        <div class="clt-card-message">
                            ${message}
                            <br><br>
                            Seu ganho atual: <strong style="color: ${isBelowThreshold ? 'var(--accent-red)' : 'var(--accent-green)'}">${fmt(lucroPorHora)}/h</strong>.
                        </div>
                        
                        <button class="clt-explanation-btn" onclick="document.getElementById('clt-explanation-content').classList.toggle('active')">
                            Entenda o cálculo (PEA) 
                            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>
                        </button>

                        <div id="clt-explanation-content" class="clt-explanation-content">
                            <div style="margin-bottom: 10px; font-weight: 600; color: var(--text-primary);">🎯 Calculando Seu Valor Mínimo por Hora como Autônomo</div>
                            <p style="margin-bottom: 8px;">Para descobrir o valor por hora que torna mais vantajoso ser MEI do que CLT, usamos o <strong>Ponto de Equilíbrio Autônomo (PEA)</strong>.</p>
                            
                            <p style="margin-bottom: 4px;"><strong>1. Consolidação da Renda Perdida (CLT)</strong></p>
                            <ul>
                                <li>Salário Líquido + Benefícios (13º, Férias + 1/3, FGTS).</li>
                                <li>Benefícios Diários (VA/VR) que você custeia.</li>
                            </ul>

                            <p style="margin-bottom: 4px; margin-top: 8px;"><strong>2. Adição dos Novos Custos (MEI)</strong></p>
                            <ul>
                                <li>Impostos (DAS-MEI).</li>
                                <li>Despesas essenciais (Internet, manutenção, etc.).</li>
                            </ul>

                            <p style="margin-bottom: 4px; margin-top: 8px;"><strong>3. Resultado Final</strong></p>
                            <p>Soma-se tudo e divide pela jornada mensal (220h). Se o seu ganho por hora for superior a esse valor (estimado aqui em R$ 20,00), o trabalho autônomo compensa financeiramente.</p>
                        </div>
                    `;
                    summaryTextEl.appendChild(cltCard);
                }

                // --- 7. ATUALIZAR KPIs E GRÁFICOS ---
                const kpiProfitHour = document.getElementById('kpi-profit-hour');
                const kpiProfitKm = document.getElementById('kpi-profit-km');
                const kpiRevKm = document.getElementById('kpi-rev-km');

                // Recalculating strict KPIs for the cards
                const metricProfitHour = somaHoras > 0 ? (weeklyNetProfit / somaHoras) : 0;
                const metricProfitKm = somaKm > 0 ? (weeklyNetProfit / somaKm) : 0;
                const metricRevKm = somaKm > 0 ? (somaReceita / somaKm) : 0;

                if (kpiProfitHour) kpiProfitHour.textContent = fmt(metricProfitHour) + "/h";
                if (kpiProfitKm) kpiProfitKm.textContent = fmt(metricProfitKm) + "/km";
                if (kpiRevKm) kpiRevKm.textContent = fmt(metricRevKm) + "/km";


                // --- GENERATE CHARTS ---
                const chartProfitContainer = document.getElementById('chart-profit-trend');
                const chartRevExpContainer = document.getElementById('chart-rev-exp');

                if (chartProfitContainer && chartRevExpContainer) {
                    chartProfitContainer.innerHTML = '';
                    chartRevExpContainer.innerHTML = '';

                    const labels = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
                    let maxVal = 0;

                    // First pass to find max value for scaling
                    const dailyDataMap = [];
                    for (let i = 0; i < 7; i++) {
                        const d = new Date(startOfWeek);
                        d.setDate(startOfWeek.getDate() + i);
                        const dateKey = d.toISOString().split('T')[0];
                        const entry = state.entries[dateKey]; // Get the raw entry

                        // Recalculate receitaDia and despesaDia for the chart
                        const receitaDiaChart = entry ? Object.keys(entry).filter(k => k.startsWith('ganhos')).reduce((acc, key) => acc + entry[key], 0) : 0;
                        const despesaKeysChart = ['gasolina', 'gnv', 'eletroposto', 'alimentacao', 'pedagio', 'manutencao'];
                        const despesaDiaChart = entry ? despesaKeysChart.reduce((acc, key) => acc + (entry[key] || 0), 0) : 0;

                        const lucro = receitaDiaChart - despesaDiaChart;

                        dailyDataMap.push({ label: labels[i], lucro, receita: receitaDiaChart, despesa: despesaDiaChart });

                        maxVal = Math.max(maxVal, receitaDiaChart, despesaDiaChart, Math.abs(lucro));
                    }

                    if (maxVal === 0) maxVal = 100; // Prevent div by zero

                    dailyDataMap.forEach(d => {
                        // Profit Chart Bar
                        // Simple positive bar for now. If negative, maybe red bar growing down?
                        // For simplicity in CSS bar chart: height is always positive. checking sign for color.
                        const profitHeight = (Math.abs(d.lucro) / maxVal) * 100;
                        const profitColor = d.lucro >= 0 ? 'var(--accent-blue)' : 'var(--accent-red)';

                        // Profit Bar HTML
                        const barGroup = document.createElement('div');
                        barGroup.style.cssText = 'flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 100%;';
                        barGroup.innerHTML = `
                            <div style="height: ${profitHeight}%; width: 100%; background: ${profitColor}; border-radius: 4px 4px 0 0; min-height: 4px; position: relative;" title="Lucro: ${fmt(d.lucro)}"></div>
                            <span style="font-size: 10px; color: var(--text-secondary); margin-top: 4px;">${d.label}</span>
                        `;
                        chartProfitContainer.appendChild(barGroup);


                        // Rev vs Exp Chart
                        const revHeight = (d.receita / maxVal) * 100;
                        const expHeight = (d.despesa / maxVal) * 100;

                        const revExpGroup = document.createElement('div');
                        revExpGroup.style.cssText = 'flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 100%;';

                        // Side by side bars wrapper
                        revExpGroup.innerHTML = `
                            <div style="display: flex; gap: 2px; align-items: flex-end; width: 100%; height: 100%; justify-content: center;">
                                <div style="height: ${revHeight}%; width: 45%; background: var(--accent-green); border-radius: 2px 2px 0 0;" title="Receita: ${fmt(d.receita)}"></div>
                                <div style="height: ${expHeight}%; width: 45%; background: var(--accent-red); border-radius: 2px 2px 0 0;" title="Despesa: ${fmt(d.despesa)}"></div>
                            </div>
                            <span style="font-size: 10px; color: var(--text-secondary); margin-top: 4px;">${d.label}</span>
                        `;
                        chartRevExpContainer.appendChild(revExpGroup);
                    });
                }
            }
        }
    }

    function renderMonthSummary() {
        const listEl = document.getElementById('month-summary-list');
        const summaryTextEl = document.getElementById('month-smart-summary-text');
        const navDisplayEl = document.getElementById('current-month-display');
        const prevBtn = document.getElementById('prev-month-btn');
        const nextBtn = document.getElementById('next-month-btn');
        const monthDatePicker = document.getElementById('month-date-picker');

        if (!listEl) return;

        // Initialize to previous month (Closed Month) by default
        if (typeof state.monthOffset === 'undefined' || state.monthOffset > -1) state.monthOffset = -1;

        const fmt = (v) => v.toLocaleString('pt-BR', {
            style: 'currency',
            currency: 'BRL'
        });

        // Nav Handlers
        if (prevBtn) prevBtn.onclick = () => {
            state.monthOffset--;
            renderMonthSummary();
        };
        // Only allow next if it's not the last closed month (offset -1)
        if (nextBtn) {
            nextBtn.onclick = () => {
                if (state.monthOffset < -1) {
                    state.monthOffset++;
                    renderMonthSummary();
                }
            };
            // Visual disable
            if (state.monthOffset >= -1) {
                nextBtn.style.opacity = '0.3';
                nextBtn.style.pointerEvents = 'none';
            } else {
                nextBtn.style.opacity = '1';
                nextBtn.style.pointerEvents = 'auto';
            }
        }

        // Date Picker Handler
        if (navDisplayEl && monthDatePicker) {
            // Set Max Date to Previous Month
            const now = new Date();
            const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1); // 1st of previous month
            const maxStr = prevMonth.toISOString().slice(0, 7); // YYYY-MM
            monthDatePicker.max = maxStr;

            navDisplayEl.onclick = () => {
                try {
                    monthDatePicker.showPicker();
                } catch (e) {
                    monthDatePicker.focus();
                    monthDatePicker.click();
                }
            };
            monthDatePicker.onchange = (e) => {
                if (e.target.value) {
                    const selectedDate = new Date(e.target.value + '-01T00:00:00'); // YYYY-MM
                    const currentDate = new Date();

                    // Start of months
                    const currentMonthStart = new Date(currentDate.getFullYear(), currentDate.getMonth(), 1);
                    const selectedMonthStart = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);

                    // Diff in months
                    const diffMonths = (selectedMonthStart.getFullYear() - currentMonthStart.getFullYear()) * 12 + (selectedMonthStart.getMonth() - currentMonthStart.getMonth());

                    // Enforce restriction
                    if (diffMonths > -1) {
                        alert("Apenas meses fechados estão disponíveis.");
                        state.monthOffset = -1;
                    } else {
                        state.monthOffset = diffMonths;
                    }
                    renderMonthSummary();
                }
            };
        }

        listEl.innerHTML = '';
        listEl.className = 'timeline-list';

        // Calculate Month Range
        const now = new Date();
        // Recalculate based on possibly clamped offset
        const targetDate = new Date(now.getFullYear(), now.getMonth() + state.monthOffset, 1);
        const monthStart = new Date(targetDate.getFullYear(), targetDate.getMonth(), 1);
        const monthEnd = new Date(targetDate.getFullYear(), targetDate.getMonth() + 1, 0); // Last day of month

        // Update Display
        const monthName = monthStart.toLocaleDateString('pt-BR', {
            month: 'long',
            year: 'numeric'
        });
        if (navDisplayEl) navDisplayEl.innerHTML = monthName.charAt(0).toUpperCase() + monthName.slice(1) +
            ` <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-left: 5px; vertical-align: middle; opacity: 0.7;"><rect width="18" height="18" x="3" y="4" rx="2" ry="2"/><line x1="16" x2="16" y1="2" y2="6"/><line x1="8" x2="8" y1="2" y2="6"/><line x1="3" x2="21" y1="10" y2="10"/></svg>`;


        let somaReceita = 0;
        let somaDespesasVar = 0;
        let somaDespesasAlimComb = 0;
        let somaKm = 0;
        let somaHoras = 0;
        let diasTrabalhados = 0;

        // Structure to aggregate weeks
        // We will organize by "Week Number" within the month
        const weeklyDataMap = [];

        let currentWeekData = null;
        let currentWeekIndex = 0;

        // Iterate days
        for (let d = 1; d <= monthEnd.getDate(); d++) {
            const currentDay = new Date(monthStart.getFullYear(), monthStart.getMonth(), d);
            const dateKey = currentDay.toISOString().split('T')[0];
            const hasData = state.entries[dateKey];

            // Check if we need to start a new week
            // Logic: Start a new week if it's the 1st day OR if currentDay is Monday
            if (d === 1 || currentDay.getDay() === 1) { // 1 = Monday
                if (currentWeekData) {
                    weeklyDataMap.push(currentWeekData);
                }
                currentWeekIndex++;
                currentWeekData = {
                    weekIndex: currentWeekIndex,
                    startDate: new Date(currentDay),
                    endDate: new Date(currentDay), // Will update as we go
                    receita: 0,
                    despesa: 0,
                    km: 0,
                    horas: 0,
                    lucro: 0,
                    daysWithData: 0
                };
            }

            // Update end date of current week
            if (currentWeekData) currentWeekData.endDate = new Date(currentDay);

            // Calculate daily totals to add to week
            if (hasData) {
                const entry = state.entries[dateKey];

                let receitaDia = 0;
                let despesaDia = 0;
                let kmDia = 0;
                let horasDia = 0;

                // Revenue
                Object.keys(entry).forEach(key => {
                    if (key.startsWith('ganhos')) receitaDia += (parseFloat(entry[key]) || 0);
                });

                // Expenses
                const despesaKeys = ['gasolina', 'gnv', 'eletroposto', 'alimentacao', 'pedagio', 'manutencao'];
                const alimCombKeys = ['gasolina', 'gnv', 'alimentacao'];

                despesaKeys.forEach(key => {
                    const val = parseFloat(entry[key]) || 0;
                    despesaDia += val;
                    if (alimCombKeys.includes(key)) somaDespesasAlimComb += val;
                });

                // KM & Hours
                const kmIni = parseFloat(entry.kmInicial) || 0;
                const kmFin = parseFloat(entry.kmFinal) || 0;
                if (kmFin > kmIni) kmDia = kmFin - kmIni;

                const horaIniStr = entry.horaInicial;
                const horaFinStr = entry.horaFinal;
                if (horaIniStr && horaFinStr) {
                    const h1 = new Date(`1970-01-01T${horaIniStr}`);
                    const h2 = new Date(`1970-01-01T${horaFinStr}`);
                    let diffMs = h2 - h1;
                    if (diffMs < 0) diffMs += 24 * 60 * 60 * 1000;
                    horasDia = diffMs / (1000 * 60 * 60);
                }

                if (receitaDia > 0 || despesaDia > 0 || kmDia > 0 || horasDia > 0) {
                    diasTrabalhados++;
                    if (currentWeekData) currentWeekData.daysWithData++;
                }

                somaReceita += receitaDia;
                somaDespesasVar += despesaDia;
                somaKm += kmDia;
                somaHoras += horasDia;

                // Add to weekly aggregator
                if (currentWeekData) {
                    currentWeekData.receita += receitaDia;
                    currentWeekData.despesa += despesaDia;
                    currentWeekData.lucro += (receitaDia - despesaDia);
                    currentWeekData.km += kmDia;
                    currentWeekData.horas += horasDia;
                }
            }
        }
        // Push the last week
        if (currentWeekData) {
            weeklyDataMap.push(currentWeekData);
        }

        // --- RENDER WEEKLY TIMELINE ---
        weeklyDataMap.forEach(week => {
            const li = document.createElement('li');
            li.className = 'week-summary-item timeline-item';

            const startStr = week.startDate.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
            const endStr = week.endDate.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

            const saldoClass = week.lucro >= 0 ? 'success' : 'danger';

            // Day Off Style or Empty logic not needed for weeks generally, assuming always some data or 0.

            const formatHours = (decimalHours) => {
                const h = Math.floor(decimalHours);
                const m = Math.round((decimalHours - h) * 60);
                return `${h}:${m.toString().padStart(2, '0')}h`;
            };

            li.innerHTML = `
                <div class="timeline-left">
                    <div class="timeline-icon">
                        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                        </svg>
                    </div>
                    <div class="timeline-line"></div>
                </div>
                <div class="timeline-content">
                    <div class="timeline-header">
                        <div class="timeline-date-group">
                            <span class="timeline-date-small">${startStr} - ${endStr}</span>
                            <span class="timeline-day-name">Semana ${week.weekIndex}</span>
                        </div>
                        <span class="timeline-profit ${week.lucro >= 0 ? 'info' : 'danger'}">
                            ${fmt(week.lucro)}
                        </span>
                    </div>

                    <div class="timeline-card">
                         <div class="timeline-row">
                            <span class="timeline-label">Recebimentos</span>
                            <div class="timeline-dots"></div>
                            <span class="timeline-value success">${fmt(week.receita)}</span>
                        </div>
                        <div class="timeline-row">
                            <span class="timeline-label">Despesas</span>
                            <div class="timeline-dots"></div>
                            <span class="timeline-value danger">${fmt(week.despesa)}</span>
                        </div>
                         ${week.km > 0 || week.horas > 0 ? `
                        <div class="timeline-row" style="margin-top: 8px; justify-content: flex-start; gap: 15px;">
                             ${week.km > 0 ? `<span class="metric-km" style="font-size: 13px; font-weight: 600;">${Math.max(0, week.km).toFixed(0)} km</span>` : ''}
                             ${week.horas > 0 ? `<span class="metric-time" style="font-size: 13px; font-weight: 600; margin-left: auto;">${formatHours(week.horas)}</span>` : ''}
                        </div>
                        ` : ''}
                    </div>
                </div>
            `;

            // Optional: Click to Navigate to that week? 
            // For now, static summary.

            listEl.appendChild(li);
        });


        // --- CALC METRICS ---
        // 1. Fixed Expenses (Monthly total, not proportional since it's a month view)
        // However, if we are viewing a PAST month, we should use the fixed expenses of THAT month?
        // App simplifies: uses current fixed expenses configuration.
        const totalMonthlyFixedExpenses = state.despesasFixas.reduce((sum, item) => sum + item.valor, 0);

        // 2. Net Profit
        const monthlyNetProfit = somaReceita - somaDespesasVar - totalMonthlyFixedExpenses;
        const monthlyTotalCost = somaDespesasVar + totalMonthlyFixedExpenses;

        // 3. Averages
        const divisorMedia = diasTrabalhados > 0 ? diasTrabalhados : 1;
        const avgLucroDia = monthlyNetProfit / divisorMedia;

        // 4. Efficiency
        const lucroPorHora = somaHoras > 0 ? (monthlyNetProfit / somaHoras) : 0;
        const ganhoPorKm = somaKm > 0 ? (monthlyNetProfit / somaKm) : 0; // Profit/KM
        const receitaPorKm = somaKm > 0 ? (somaReceita / somaKm) : 0; // Revenue/KM

        // --- UPDATE TEXT ---
        const monthSmartSummaryCard = document.getElementById('month-smart-summary-card');
        const monthAnalyticsSection = document.getElementById('month-analytics-section');

        if (summaryTextEl) {
            if (diasTrabalhados === 0) {
                // --- EMPTY STATE ---
                // Hide Summary Card, Analytics
                if (monthSmartSummaryCard) monthSmartSummaryCard.style.display = 'none';
                if (monthAnalyticsSection) monthAnalyticsSection.style.display = 'none';

                // Set Empty Message in Timeline List
                listEl.innerHTML = `
                    <div class="empty-state-card" style="text-align: center; padding: 40px 20px; color: var(--text-secondary); background: var(--card-color); border-radius: 12px; border: 1px solid var(--border-color); margin-top: 20px;">
                        <svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" style="margin-bottom: 15px; opacity: 0.5;">
                            <rect width="18" height="18" x="3" y="4" rx="2" ry="2"/>
                            <line x1="16" x2="16" y1="2" y2="6"/>
                            <line x1="8" x2="8" y1="2" y2="6"/>
                            <line x1="3" x2="21" y1="10" y2="10"/>
                        </svg>
                        <h3 style="font-size: 16px; margin-bottom: 5px; color: var(--text-primary);">Sem dados neste mês</h3>
                        <p style="font-size: 13px;">Ainda não há registros preenchidos para este período.</p>
                    </div>
                `;

            } else {
                // --- HAS DATA ---
                // Show Summary Card, Analytics (Restore default)
                if (monthSmartSummaryCard) monthSmartSummaryCard.style.display = '';
                if (monthAnalyticsSection) monthAnalyticsSection.style.display = '';

                summaryTextEl.innerHTML = `
                    Neste mês, você obteve um Lucro Líquido de <strong class="info">${fmt(monthlyNetProfit)}</strong>.<br>
                    Faturamento: <strong class="success">${fmt(somaReceita)}</strong>.<br>
                    Custos Totais (Variáveis + Fixos): <strong class="danger">${fmt(monthlyTotalCost)}</strong>.<br><br>

                    Dias trabalhados: <strong>${diasTrabalhados}</strong>.<br>
                    Média de lucro diário: <strong class="info">${fmt(avgLucroDia)}</strong>.<br>
                    Total rodado: <strong class="metric-km">${somaKm.toFixed(0)} km</strong>.
                 `;
            }
        }

        // --- UPDATE KPIs ---
        // --- UPDATE KPIs ---
        const kpiProfitHour = document.getElementById('month-kpi-profit-hour');
        const kpiProfitKm = document.getElementById('month-kpi-profit-km');
        const kpiRevKm = document.getElementById('month-kpi-rev-km');

        if (kpiProfitHour) kpiProfitHour.textContent = (diasTrabalhados > 0 && somaHoras > 0) ? fmt(lucroPorHora) + "/h" : 'R$ 0,00/h';
        if (kpiProfitKm) kpiProfitKm.textContent = (diasTrabalhados > 0 && somaKm > 0) ? fmt(ganhoPorKm) + "/km" : 'R$ 0,00/km';
        if (kpiRevKm) kpiRevKm.textContent = (diasTrabalhados > 0 && somaKm > 0) ? fmt(receitaPorKm) + "/km" : 'R$ 0,00/km';

        // --- GENERATE MONTH CHARTS (WEEKLY AGG) ---
        const chartProfitContainer = document.getElementById('month-chart-profit-trend');
        const chartRevExpContainer = document.getElementById('month-chart-rev-exp');

        if (chartProfitContainer && chartRevExpContainer) {
            chartProfitContainer.innerHTML = '';
            chartRevExpContainer.innerHTML = '';

            let maxVal = 0;
            weeklyDataMap.forEach(d => {
                maxVal = Math.max(maxVal, d.receita, d.despesa, Math.abs(d.lucro));
            });
            if (maxVal === 0) maxVal = 100;

            weeklyDataMap.forEach(d => {
                // Profit Bar
                const profitHeight = (Math.abs(d.lucro) / maxVal) * 100;
                const profitColor = d.lucro >= 0 ? 'var(--accent-blue)' : 'var(--accent-red)';

                const barGroup = document.createElement('div');
                barGroup.style.cssText = 'flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 100%;';
                barGroup.innerHTML = `
                    <div style="height: ${profitHeight}%; width: 60%; background: ${profitColor}; border-radius: 4px 4px 0 0; min-height: 4px; position: relative;" title="Semana ${d.weekIndex}\nLucro: ${fmt(d.lucro)}"></div>
                    <span style="font-size: 10px; color: var(--text-secondary); margin-top: 4px;">Sem ${d.weekIndex}</span>
                `;
                chartProfitContainer.appendChild(barGroup);

                // Rev vs Exp
                const revHeight = (d.receita / maxVal) * 100;
                const expHeight = (d.despesa / maxVal) * 100;

                const revExpGroup = document.createElement('div');
                revExpGroup.style.cssText = 'flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 100%;';
                revExpGroup.innerHTML = `
                    <div style="display: flex; gap: 4px; align-items: flex-end; width: 100%; height: 100%; justify-content: center;">
                        <div style="height: ${revHeight}%; width: 20px; background: var(--accent-green); border-radius: 2px 2px 0 0;" title="Receita: ${fmt(d.receita)}"></div>
                        <div style="height: ${expHeight}%; width: 20px; background: var(--accent-red); border-radius: 2px 2px 0 0;" title="Despesa: ${fmt(d.despesa)}"></div>
                    </div>
                    <span style="font-size: 10px; color: var(--text-secondary); margin-top: 4px;">Sem ${d.weekIndex}</span>
                `;
                chartRevExpContainer.appendChild(revExpGroup);
            });
        }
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
        document.getElementById('settings-confirm').onclick = saveSettings;
        document.getElementById('settings-cancel').onclick = closeSettingsModal;
        document.getElementById('settings-manual').onclick = () => {
            closeSettingsModal(); openManualModal();
        };
        document.getElementById('settings-share').onclick = () => {
            closeSettingsModal(); openShareModal();
        };
        document.getElementById('btn-export-json').onclick = exportDataToJson;
        document.getElementById('btn-import-json').onclick = importDataFromJson;
        document.getElementById('btn-export-csv').onclick = exportDataToCsv;

        const btnForceUpdate = document.getElementById('btn-force-update');
        if (btnForceUpdate) {
            btnForceUpdate.onclick = async () => {
                if (confirm('Isso irá buscar a versão mais recente e limpar dados temporários. Continuar?')) {
                    showNotification('Atualizando sistema...', 'info');

                    // 1. Unregister Service Workers
                    if ('serviceWorker' in navigator) {
                        try {
                            const registrations = await navigator.serviceWorker.getRegistrations();
                            for (const registration of registrations) {
                                await registration.unregister();
                            }
                        } catch (e) { console.error('SW Unregister Error:', e); }
                    }

                    // 2. Clear Caches
                    if ('caches' in window) {
                        try {
                            const keys = await caches.keys();
                            await Promise.all(keys.map(key => caches.delete(key)));
                        } catch (e) { console.error('Cache Clear Error:', e); }
                    }

                    // 3. Reload
                    setTimeout(() => window.location.reload(true), 500);
                }
            };
        }

        document.getElementById('btn-logout').onclick = () => {
            auth.signOut();
            localStorage.removeItem('loginTimestamp');
            closeSettingsModal();
            showNotification('Desconectado com sucesso!', 'info');
        };
        modal.classList.add('show');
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
            if (unicaDateBtn) unicaDateBtn.textContent = formatDateForButton(today);
            if (recorrenteDateBtn) recorrenteDateBtn.textContent = formatDateForButton(today);
            if (parceladaDateBtn) parceladaDateBtn.textContent = formatDateForButton(today);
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
        const formatDateLocal = (date) => {
            const offset = date.getTimezoneOffset() * 60000;
            return new Date(date - offset).toISOString().split('T')[0];
        };
        const today = new Date();
        const past30Days = new Date(today);
        past30Days.setDate(today.getDate() - 30);

        const initialStartDate = formatDateLocal(past30Days);
        const initialEndDate = formatDateLocal(today);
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
        let weekdayPerformanceReportPeriod = { 0: { lucro: 0, dias: 0 }, 1: { lucro: 0, dias: 0 }, 2: { lucro: 0, dias: 0 }, 3: { lucro: 0, dias: 0 }, 4: { lucro: 0, dias: 0 }, 5: { lucro: 0, dias: 0 }, 6: { lucro: 0, dias: 0 } };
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
        let weekdayPerformanceCurrentWeek = { 0: { lucro: 0, dias: 0 }, 1: { lucro: 0, dias: 0 }, 2: { lucro: 0, dias: 0 }, 3: { lucro: 0, dias: 0 }, 4: { lucro: 0, dias: 0 }, 5: { lucro: 0, dias: 0 }, 6: { lucro: 0, dias: 0 } };
        const today = new Date(state.currentDate + 'T00:00:00');
        let dayOfWeek = today.getDay(); // 0 for Sunday, 1 for Monday, etc.

        // Ajuste para começar na Segunda (Monday)
        const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;

        const startOfCurrentWeek = new Date(today);
        startOfCurrentWeek.setDate(today.getDate() - diffToMonday); // Go back to Monday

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

        // Cálculos por KM
        const custoKm = totalKm > 0 ? despesaTotal / totalKm : 0;
        const lucroKm = totalKm > 0 ? lucroLiquido / totalKm : 0;
        const receitaKm = totalKm > 0 ? receitaBruta / totalKm : 0; // Receita Bruta por KM
        // const receitaKmSemFixas = totalKm > 0 ? (receitaBruta - despesasVariaveis) / totalKm : 0; // Removido pois é redundante com Custo KM ou confuso

        // Cálculos por Hora
        const lucroHora = totalHoras > 0 ? lucroLiquido / totalHoras : 0;
        const receitaHora = totalHoras > 0 ? receitaBruta / totalHoras : 0; // Nova métrica útil

        // Médias Diárias
        const ganhoPorDia = daysWorked > 0 ? receitaBruta / daysWorked : 0;
        const ganhoPorDiaLiquido = daysWorked > 0 ? lucroLiquido / daysWorked : 0;

        // Taxas
        const taxaCombustivel = receitaBruta > 0 ? (despesaCombustivel / receitaBruta) * 100 : 0;
        const mediaLucroDiario = daysWorked > 0 ? lucroLiquido / daysWorked : 0;
        const pontoEquilibrio = mediaLucroDiario > 0 ? despesasFixasPeriodo / mediaLucroDiario : 0;

        // Atualização do DOM
        document.getElementById('report-receita-bruta').textContent = formatCurrencyRounded(receitaBruta);
        document.getElementById('report-despesa-total').textContent = formatCurrencyRounded(despesaTotal);
        document.getElementById('report-ganho-bruto').textContent = formatCurrencyRounded(ganhoBruto);
        document.getElementById('report-lucro-liquido').textContent = formatCurrencyRounded(lucroLiquido);
        document.getElementById('report-total-km').textContent = `${totalKm.toFixed(0)} km`;

        // Métricas de KM
        const elCustoKm = document.getElementById('report-custo-km');
        if (elCustoKm) elCustoKm.textContent = formatCurrencyRounded(custoKm);

        const elLucroKm = document.getElementById('report-lucro-km');
        if (elLucroKm) elLucroKm.textContent = formatCurrencyRounded(lucroKm);

        const elReceitaKm = document.getElementById('report-receita-km');
        if (elReceitaKm) elReceitaKm.textContent = formatCurrencyRounded(receitaKm);

        // Métricas de Hora
        const elLucroHora = document.getElementById('report-lucro-hora');
        if (elLucroHora) elLucroHora.textContent = `${formatCurrencyRounded(lucroHora)}/h`;

        const elReceitaHora = document.getElementById('report-receita-hora'); // Vamos ver se existe no HTML, se não existir tudo bem
        if (elReceitaHora) elReceitaHora.textContent = `${formatCurrencyRounded(receitaHora)}/h`;

        // Métricas Diárias
        document.getElementById('report-ganho-dia').textContent = formatCurrencyRounded(ganhoPorDia);
        document.getElementById('report-ganho-dia-liquido').textContent = formatCurrencyRounded(ganhoPorDiaLiquido);

        // Taxa Combustível (CORREÇÃO SOLICITADA)
        const elTaxaCombustivel = document.getElementById('report-taxa-combustivel');
        if (elTaxaCombustivel) {
            elTaxaCombustivel.textContent = `${taxaCombustivel.toFixed(1)}%`;
            // Adicionar classe de cor dependendo da eficiência? Opcional.
        }

        const elPontoEquilibrio = document.getElementById('report-ponto-equilibrio');
        if (elPontoEquilibrio) {
            elPontoEquilibrio.textContent = `${pontoEquilibrio.toFixed(1)} dias`;
        }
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
        if (!start || !end || (start === "00:00" && end === "00:00")) return 0;
        try {
            const [h1, m1] = start.split(':').map(Number);
            const [h2, m2] = end.split(':').map(Number);
            let diff = (h2 * 60 + m2) - (h1 * 60 + m1);
            if (diff < 0) { diff += 24 * 60; }
            return diff > 0 ? diff / 60 : 0;
        } catch (e) { return 0; }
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
                responsive: true, maintainAspectRatio: false,
                scales: {
                    y: { beginAtZero: true, ticks: { color: textColor }, grid: { color: gridColor } },
                    x: { ticks: { color: textColor }, grid: { display: false } }
                },
                plugins: {
                    legend: {
                        display: true, // Ensure legend is displayed
                        labels: {
                            color: textColor,
                            font: {
                                size: 14
                            }
                        }
                    }
                }
            }
        });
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
                            color: textColor,
                            padding: 20,
                            font: {
                                size: 14
                            }
                        }
                    },
                    title: {
                        display: true,
                        text: 'Análise de Despesas', // Título correto para Pie Chart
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
                            label: function (context) {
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
                            color: textColor,
                            padding: 20,
                            font: {
                                size: 14
                            }
                        }
                    },
                    title: {
                        display: true,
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
                            label: function (context) {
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
        }); keypad.btnCancel.addEventListener('click', () => { closeKeypad(); });
    } function openKeypad(initialValue, isMetric = false, isTime = false, saveCallback, allowSumMode = false) {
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

            keypad.modal.querySelector('.keypad-container').insertBefore(sumDisplay, normalDisplay);
        }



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

        } updateKeypadDisplay();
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
        if (actionSheet.modal) actionSheet.modal.classList.add('show');
    }

    function closeActionSheet() {
        state.currentActionExpenseId = null;
        if (actionSheet.modal) actionSheet.modal.classList.remove('show');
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

    function updateSmartSummary(entry) {
        const summaryCard = document.getElementById('smart-summary-card');
        const summaryText = document.getElementById('smart-summary-text');
        if (!summaryCard || !summaryText) return;

        // Condição de Visibilidade: Só mostrar se as Métricas Principais estiverem preenchidas e diferentes do padrão
        const isKmFinalFilled = entry.kmFinal > 0;
        const isTimeFilled = entry.horaInicial !== '00:00' && entry.horaFinal !== '00:00';

        if (!isKmFinalFilled || !isTimeFilled) {
            summaryCard.style.display = 'none';
            return;
        }

        // Métricas Básicas
        const kmRodados = (entry.kmFinal > entry.kmInicial) ? (entry.kmFinal - entry.kmInicial) : 0;

        const receitaTotal = Object.keys(entry)
            .filter(k => k.startsWith('ganhos'))
            .reduce((acc, key) => acc + (entry[key] || 0), 0);

        const despesasDiarias = ['gasolina', 'gnv', 'eletroposto', 'alimentacao', 'pedagio', 'manutencao']
            .reduce((acc, key) => acc + (entry[key] || 0), 0);

        const saldoDia = receitaTotal - despesasDiarias;

        // Projeção
        const workingDays = state.settings.workingDays || 21;
        const projecaoMensal = saldoDia * workingDays;

        // Cálculo de Despesas Fixas Mensais (Antecipado para usar no cálculo de eficiência real)
        let totalMonthlyFixedExpenses = 0;
        const today = new Date(state.currentDate + 'T00:00:00');
        const currentMonth = today.getMonth();
        const currentYear = today.getFullYear();

        state.despesasFixas.forEach(desp => {
            const startDate = new Date(desp.dataInicio + 'T00:00:00');
            if (desp.tipo === 'recorrente') {
                if (startDate <= today) {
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

        const salarioLiquido = projecaoMensal - totalMonthlyFixedExpenses;

        // Eficiência (Cálculos de Retorno)
        const dailyFixedCost = totalMonthlyFixedExpenses / workingDays;
        const totalDailyCostReal = despesasDiarias + dailyFixedCost;

        // Evitar divisão por zero
        const ganhoPorReal = despesasDiarias > 0 ? (receitaTotal / despesasDiarias) : receitaTotal;
        const ganhoPorRealLiquido = totalDailyCostReal > 0 ? (receitaTotal / totalDailyCostReal) : receitaTotal;
        const ganhoPorKm = kmRodados > 0 ? (receitaTotal / kmRodados) : 0;

        // Cálculo de horas para eficiência
        const horasTrabalhadas = calculateHours(entry.horaInicial, entry.horaFinal);
        const lucroPorHora = horasTrabalhadas > 0 ? (saldoDia / horasTrabalhadas) : 0;

        // Formatação
        const fmtMoeda = (val) => val.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

        summaryCard.style.display = 'block';

        summaryText.innerHTML = `
            Seu desempenho financeiro do dia resultou em um Lucro Líquido de <strong class="info">${fmtMoeda(saldoDia)}</strong>, alcançado a partir de um Faturamento de <strong class="success">${fmtMoeda(receitaTotal)}</strong> e Custos Operacionais de <strong class="danger">${fmtMoeda(despesasDiarias)}</strong>.<br><br>
            
            Os indicadores de eficiência registraram ganhos de <strong class="metric-time">${fmtMoeda(lucroPorHora)}</strong> por hora e <strong class="metric-km">${fmtMoeda(ganhoPorKm)}</strong> por quilômetro.<br><br>
            
            O Retorno Líquido (real) foi de <strong class="info">${fmtMoeda(ganhoPorRealLiquido)}</strong> por real gasto, representando o lucro efetivo após a dedução de todas as despesas cadastradas.<br><br>
            
            Com base neste ritmo, a projeção é que a Meta Mensal (em ${workingDays} dias) atinja <strong class="info">${fmtMoeda(projecaoMensal)}</strong>, resultando em um Salário Líquido Estimado (após todas as despesas) de <strong class="info">${fmtMoeda(salarioLiquido)}</strong>.
        `;
    }

    // --- Lógica do Modal de Resumo Semanal ---
    const btnWeekView = document.getElementById('btn-week-view');
    const weekModal = document.getElementById('week-summary-modal');
    const closeWeekModal = document.getElementById('close-week-modal');

    if (btnWeekView && weekModal) {
        btnWeekView.addEventListener('click', () => {
            weekModal.classList.add('active');
            renderWeekSummary(); // Renderiza ao abrir
        });
    }

    if (closeWeekModal && weekModal) {
        closeWeekModal.addEventListener('click', () => {
            weekModal.classList.remove('active');
        });
    }

    // Fechar ao clicar fora
    if (weekModal) {
        weekModal.addEventListener('click', (e) => {
            if (e.target === weekModal) {
                weekModal.classList.remove('active');
            }
        });
    }

}); // Fim do DOMContentLoaded

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        let refreshing = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (refreshing) return;
            refreshing = true;
            window.location.reload();
        });

        navigator.serviceWorker.register('/sw.js').then(registration => {
            // Check for updates on load
            registration.update();

            // Listen for new workers
            registration.onupdatefound = () => {
                const newWorker = registration.installing;
                newWorker.onstatechange = () => {
                    if (newWorker.state === 'installed') {
                        if (navigator.serviceWorker.controller) {
                            // New version available!
                            showUpdateNotification(newWorker);
                        } else {
                            // Content cached for offline use.
                            console.log('Content is cached for offline use.');
                        }
                    }
                };
            };

            // Version check
            if (registration.active) {
                registration.active.postMessage({ type: 'GET_VERSION' });
            }
        });
    });

    navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data && event.data.type === 'VERSION') {
            const vEl = document.getElementById('app-version');
            if (vEl) vEl.textContent = `Alpha ${event.data.version}`;
        }
    });
}

function showUpdateNotification(worker) {
    // Create notification element
    const notif = document.createElement('div');
    notif.className = 'update-notification';
    notif.innerHTML = `
        <div style="flex: 1;">
            <strong>Nova versão disponível!</strong>
            <div style="font-size: 12px; opacity: 0.8;">Atualize para acessar as novidades.</div>
        </div>
        <button id="update-btn" style="background: white; color: var(--accent-primary); border: none; padding: 8px 16px; border-radius: 6px; font-weight: 600; cursor: pointer;">
            Atualizar
        </button>
    `;

    // Style
    Object.assign(notif.style, {
        position: 'fixed',
        bottom: '80px', // Above navbar
        left: '50%',
        transform: 'translateX(-50%)',
        backgroundColor: 'var(--accent-primary)',
        color: 'white',
        padding: '12px 20px',
        borderRadius: '12px',
        boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
        zIndex: '9999',
        display: 'flex',
        alignItems: 'center',
        gap: '15px',
        width: '90%',
        maxWidth: '400px',
        animation: 'slideUp 0.3s ease-out'
    });

    // Add keyframes if not exists
    if (!document.getElementById('anim-style')) {
        const style = document.createElement('style');
        style.id = 'anim-style';
        style.innerHTML = `
            @keyframes slideUp {
                from { transform: translate(-50%, 100%); opacity: 0; }
                to { transform: translate(-50%, 0); opacity: 1; }
            }
         `;
        document.head.appendChild(style);
    }

    document.body.appendChild(notif);

    document.getElementById('update-btn').addEventListener('click', () => {
        worker.postMessage({ type: 'SKIP_WAITING' });
        notif.remove();
    });
}
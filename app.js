// ARQUIVO: app.js
// ====================================================== 
// APP.JS - LÓGICA DO DIÁRIO DE BORDO PWA (Refatorado)
// ====================================================== 

const formatDateForButton = (dateString) => {
    if (!dateString) return "--/--/----";
    const [year, month, day] = dateString.split('-');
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
            goal: 3000, // R$3000/mês
            workingDays: 22, // 22 dias/mês
            pricePerKm: 3.5, // R$3.5/km
            fuelEfficiency: 10, // 10 km/l
            fuelPrice: 5.5 // R$5.5/litro
        },
        currentPage: 'diario',
        db: db,
        chartInstances: {
            weekdayChart: null,
            expensePieChart: null
        }
    };

    // --- Firebase Auth State Listener ---
    // ======================================================
    // ATUALIZAÇÃO (MERGE): 
    // Adicionado async/await para garantir que loadData()
    // termine antes de init() ser chamado.
    // ======================================================
    auth.onAuthStateChanged(async (user) => {
        if (user) {
            state.userUid = user.uid;
            authContainer.style.display = 'none';
            appContent.style.display = 'block';
            
            await loadData(); // <-- MODIFICAÇÃO: Garante que os dados carreguem primeiro
            
            init(); // <-- Inicia a aplicação principal
        } else {
            state.userUid = null;
            authContainer.style.display = 'flex';
            appContent.style.display = 'none';
            // Limpa os dados do estado quando o usuário faz logout
            state.entries = {};
            state.despesasFixas = [];
            state.paidExpenses = {};
            // Não limpa as configurações para que o usuário possa vê-las mesmo deslogado, se necessário
            // state.settings = { default settings }; 
        }
    });

    // --- Google Login Button Listener ---
    if (googleLoginBtn) {
        googleLoginBtn.addEventListener('click', async () => {
            const provider = new firebase.auth.GoogleAuthProvider();
            try {
                await auth.signInWithPopup(provider);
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
    const keypad = {
        modal: document.getElementById('keypad-modal'),
        display: document.getElementById('keypad-display'),
        btnConfirm: document.getElementById('keypad-confirm'),
        btnCancel: document.getElementById('keypad-cancel'),
        grid: document.querySelector('.keypad-grid'),
        decimalBtn: document.getElementById('keypad-decimal'),
        currentValue: "0",
        targetInput: null, // O input que estamos editando (ex: #entry-value)
        isMetric: false, // Se é métrica (km, horas) ou monetário
        isTime: false, // Se é hora (formato HHMM)
        isSumMode: false, // NOVO: para o modo de soma
        sumValues: [], // NOVO: para armazenar os valores a serem somados
        originalValue: 0, // NOVO: Armazena o valor original do campo
        saveCallback: null // NOVO: Função para salvar o dado
    };

    // --- (NOVO) Modal de Informação ---
    const infoModal = {
        modal: document.getElementById('info-modal'),
        title: document.getElementById('info-modal-title'),
        content: document.getElementById('info-modal-content'),
        closeBtn: document.getElementById('info-modal-close')
    };

    // --- Conteúdo de Informação para Modais ---
    const INFO_CONTENT_META_DIARIA = `
        <h3>Meta Diária</h3>
        <p><strong>O que é:</strong> Valor de faturamento que você almeja alcançar no dia. É calculada automaticamente com base na sua Meta de Ganhos e Dias Trabalhados nas Configurações.</p>
        <p><strong>Como usar:</strong> Este campo é apenas para visualização. Para alterar a meta, ajuste as "Configurações".</p>
    `;

    const INFO_CONTENT_KM_ESTIMADO_META = `
        <h3>KM Estimado p/ Meta</h3>
        <p><strong>O que é:</strong> Uma estimativa de quantos quilômetros você precisará dirigir para atingir sua Meta Diária. Leva em consideração a alimentação fixa diária (R$ 25,00), o consumo do seu veículo, o preço do combustível e o valor mínimo por KM que você aceita.</p>
        <p><strong>Como usar:</strong> Este campo é apenas para visualização. Ele serve como um guia para o seu dia de trabalho.</p>
    `;



    // --- Mapeamento de Títulos ---
    const pageTitles = {
        'diario': 'Dia a Dia',
        'cadastro': 'Despesas',
        'relatorios': 'Relatórios'
    };

    // ====================================================== 
    // 1. INICIALIZAÇÃO
    // ====================================================== 

    function init() {
        // Registrar o Service Worker
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('sw.js')
                .then(reg => console.log('Service Worker registrado.', reg))
                .catch(err => console.error('Erro ao registrar Service Worker:', err));
        }

        // loadData() é chamado no onAuthStateChanged

        // Adicionar listeners de navegação
        navButtons.forEach(button => {
            button.addEventListener('click', () => {
                navigate(button.dataset.page);
            });
        });
        
        // Adicionar listeners do teclado
        setupKeypadListeners();
        
        // Adicionar listener do botão de Configurações
        const btnSettings = document.getElementById('btn-settings');
        if (btnSettings) {
            btnSettings.addEventListener('click', openSettingsModal);
        }

        // Carregar a página inicial
        navigate(state.currentPage, true);
    }

    // ====================================================== 
    // 2. NAVEGAÇÃO
    // ====================================================== 

    async function navigate(pageId, isInitialLoad = false) {
        state.currentPage = pageId;
        
        // Clona o template
        let template;
        if (pageId === 'diario') template = tDiario.content.cloneNode(true);
        else if (pageId === 'cadastro') template = tCadastro.content.cloneNode(true);
        else if (pageId === 'relatorios') template = tRelatorios.content.cloneNode(true);
        
        // Atualiza o conteúdo da página
        pageContent.innerHTML = ''; // Limpa a página
        pageContent.appendChild(template);
        
        // Atualiza o título
        headerTitle.textContent = pageTitles[pageId];
        
        // Controla a visibilidade do seletor de data
        const dateSelector = document.querySelector('.date-selector');
        if (dateSelector) dateSelector.style.display = (pageId === 'diario') ? 'block' : 'none';
        
        // Atualiza botões da nav
        updateNavButtons(pageId);
        
        // Chamar a função de renderização da página específica
        if (pageId === 'diario') {
            const datePickerBtn = document.getElementById('date-picker-btn');
            const dateDisplay = document.getElementById('date-display');
            const datePickerInput = document.getElementById('date-picker-rolldate');

            const formatDateForDisplay = (dateString) => {
                if (!dateString) return '--/--/----';
                const [year, month, day] = dateString.split('-');
                return `${day}/${month}/${year}`;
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
        } else if (pageId === 'cadastro') await renderDespesasFixas(); // Nome da função mudou
        else if (pageId === 'relatorios') renderRelatorios();

        // Configurar os collapsibles para a página recém-carregada
        setupCollapsibles();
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
        if (!state.userUid) {
            console.warn("Nenhum usuário logado. Não é possível salvar dados no Firestore.");
            return;
        }
        try {
            const userData = {
                entries: state.entries,
                settings: state.settings,
                paidExpenses: state.paidExpenses
            };
            await state.db.collection('users').doc(state.userUid).set(userData);
            console.log("Dados salvos no Firestore com sucesso!");
        } catch (error) {
            console.error("Erro ao salvar dados no Firestore:", error);
            showNotification("Erro ao salvar dados.", "error");
        }
    }

    async function saveFixedExpenses() {
        if (!state.userUid) {
            console.warn("Nenhum usuário logado. Não é possível salvar despesas fixas no Firestore.");
            return;
        }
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
                    // If no ID, it's a new expense, add it and get the new ID
                    const newDocRef = await fixedExpensesRef.add(desp);
                    desp.id = newDocRef.id; // Update the state with the new ID
                    currentIds.add(desp.id);
                }
            }

            // Delete expenses that are no longer in state.despesasFixas
            for (const id of existingIds) {
                if (!currentIds.has(id)) {
                    await fixedExpensesRef.doc(id).delete();
                }
            }
            console.log("Despesas fixas salvas/atualizadas/excluídas no Firestore com sucesso!");
        } catch (error) {
            console.error("Erro ao salvar despesas fixas no Firestore:", error);
            showNotification("Erro ao salvar despesas fixas.", "error");
        }
    }

    async function loadData() {
        if (!state.userUid) {
            console.warn("Nenhum usuário logado. Não é possível carregar dados do Firestore.");
            return;
        }
        try {
            const doc = await state.db.collection('users').doc(state.userUid).get();
            if (doc.exists) {
                const userData = doc.data();
                state.entries = userData.entries || {};
                state.paidExpenses = userData.paidExpenses || {};
                if (userData.settings) {
                    state.settings = { ...state.settings, ...userData.settings };
                }
                console.log("Dados carregados do Firestore com sucesso!");
            } else {
                console.log("Nenhum dado encontrado para este usuário. Usando valores padrão.");
                // Se não houver dados, salva o estado inicial (padrão) no Firestore
                await saveData(); 
            }
            await loadFixedExpenses(); // Carrega as despesas fixas separadamente
        } catch (error) {
            console.error("Erro ao carregar dados do Firestore:", error);
            showNotification("Erro ao carregar dados.", "error");
        }
        // ATENÇÃO: A renderização foi MOVIDA para o init()
        // para garantir que só ocorra *depois* do load.
    }

    async function loadFixedExpenses() {
        if (!state.userUid) {
            console.warn("Nenhum usuário logado. Não é possível carregar despesas fixas do Firestore.");
            return;
        }
        try {
            const querySnapshot = await state.db.collection('users').doc(state.userUid).collection('despesasFixas').get();
            state.despesasFixas = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
            console.log("Despesas fixas carregadas do Firestore com sucesso!");
        } catch (error) {
            console.error("Erro ao carregar despesas fixas do Firestore:", error);
            showNotification("Erro ao carregar despesas fixas.", "error");
        }
    }

    function getDayEntry(dateString) {
        // Garante que uma entrada exista para a data
        if (!state.entries[dateString]) {
            // Inicializa com todos os campos zerados
            state.entries[dateString] = {
                kmInicial: 0, kmFinal: 0, horaInicial: "00:00", horaFinal: "00:00",
                ganhosUber: 0, ganhos99: 0, ganhosIndriver: 0, ganhosLigacoop: 0, ganhosOutros: 0, ganhosTaxi: 0,
                gasolina: 0, gnv: 0, eletroposto: 0, alimentacao: 0, pedagio: 0, manutencao: 0,
                despesasFixasAplicadas: [] // IDs das despesas fixas já aplicadas neste dia
            };
        }
        return state.entries[dateString];
    }
    
    // ====================================================== 
    // 4. LÓGICA DA ABA "DIÁRIO" (Formulário do Dia)
    // ====================================================== 

    async function renderDiario() {
        const datePickerBtn = document.getElementById('date-picker-btn');
        const dateDisplay = document.getElementById('date-display');
        const datePickerInput = document.getElementById('date-picker-rolldate'); // Renamed for clarity, still refers to the same input element

        // --- Cálculo da Meta Diária Bruta ---
        const settings = state.settings;
        const workingDays = settings.workingDays || 21; // Evita divisão por zero

        // 1. Meta de Lucro Líquido Diária
        const netGoal = (settings.goal || 0) / workingDays;

        // 2. Custo Fixo Diário (apenas despesas do mês corrente)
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

        // 3. Custo de Combustível por KM
        const fuelEfficiency = settings.fuelEfficiency || 1; // Evita divisão por zero
        const fuelCostPerKm = (settings.fuelPrice || 0) / fuelEfficiency;

        // 4. Valor Recebido por KM
        const pricePerKm = settings.pricePerKm || 0;

        // 5. Cálculo da Meta Bruta
        let grossGoal = 0;
        const profitMargin = 1 - (fuelCostPerKm / pricePerKm);

        if (pricePerKm > 0 && profitMargin > 0) {
            grossGoal = (netGoal + dailyFixedExpenses) / profitMargin;
        } else {
            grossGoal = 0; 
        }

        const valMetaDiaria = document.getElementById('val-metaDiaria');
        if(valMetaDiaria) {
            valMetaDiaria.textContent = formatCurrency(grossGoal);
            if (grossGoal <= 0 && pricePerKm > 0) { 
                valMetaDiaria.classList.remove('success');
                valMetaDiaria.classList.add('danger');
            } else {
                valMetaDiaria.classList.add('success');
                valMetaDiaria.classList.remove('danger');
            }
        }

        // Cálculo do KM Estimado para Meta
        const fixedFoodExpense = 25; // R$ 25,00 de alimentação fixa
        let estimatedKmForGoal = 0;
        const netProfitPerKm = pricePerKm - fuelCostPerKm;

        if (netProfitPerKm > 0) {
            estimatedKmForGoal = (netGoal + fixedFoodExpense + dailyFixedExpenses) / netProfitPerKm;
        } else {
            estimatedKmForGoal = 0; 
        }

        const valKmEstimadoMeta = document.getElementById('val-kmEstimadoMeta');
        if (valKmEstimadoMeta) {
            valKmEstimadoMeta.textContent = `${estimatedKmForGoal.toFixed(0)} km`;
            if (estimatedKmForGoal <= 0 && netProfitPerKm > 0) { 
                valKmEstimadoMeta.classList.remove('info');
                valKmEstimadoMeta.classList.add('danger');
            }
            else {
                valKmEstimadoMeta.classList.add('info');
                valKmEstimadoMeta.classList.remove('danger');
            }
        }

        // Obter dados do dia
        const entry = getDayEntry(state.currentDate);

        // Mapeamento dos campos
        const fields = [
            { btn: 'btn-kmInicial', val: 'val-kmInicial', key: 'kmInicial', type: 'metric' },
            { btn: 'btn-kmFinal', val: 'val-kmFinal', key: 'kmFinal', type: 'metric' },
            { btn: 'btn-horaInicial', val: 'val-horaInicial', key: 'horaInicial', type: 'time' },
            { btn: 'btn-horaFinal', val: 'val-horaFinal', key: 'horaFinal', type: 'time' },
            { btn: 'btn-ganhosUber', val: 'val-ganhosUber', key: 'ganhosUber', type: 'currency' },
            { btn: 'btn-ganhosTaxi', val: 'val-ganhosTaxi', key: 'ganhosTaxi', type: 'currency' },
            { btn: 'btn-ganhos99', val: 'val-ganhos99', key: 'ganhos99', type: 'currency' },
            { btn: 'btn-ganhosIndriver', val: 'val-ganhosIndriver', key: 'ganhosIndriver', type: 'currency' },
            { btn: 'btn-ganhosLigacoop', val: 'val-ganhosLigacoop', key: 'ganhosLigacoop', type: 'currency' },
            { btn: 'btn-ganhosOutros', val: 'val-ganhosOutros', key: 'ganhosOutros', type: 'currency' },
            { btn: 'btn-gasolina', val: 'val-gasolina', key: 'gasolina', type: 'currency' },
            { btn: 'btn-gnv', val: 'val-gnv', key: 'gnv', type: 'currency' },
            { btn: 'btn-eletroposto', val: 'val-eletroposto', key: 'eletroposto', type: 'currency' },
            { btn: 'btn-alimentacao', val: 'val-alimentacao', key: 'alimentacao', type: 'currency' },
            { btn: 'btn-pedagio', val: 'val-pedagio', key: 'pedagio', type: 'currency' },
            { btn: 'btn-manutencao', val: 'val-manutencao', key: 'manutencao', type: 'currency' },
        ];

        fields.forEach(field => {
            const btn = document.getElementById(field.btn);
            const valEl = document.getElementById(field.val);
            
            if (btn && valEl) {
                const currentValue = entry[field.key];
                if (field.type === 'currency') {
                    valEl.textContent = formatCurrency(currentValue);
                } else {
                    valEl.textContent = currentValue;
                }

                btn.addEventListener('click', (e) => {
                    // Only open keypad in normal mode if the click is not on the add-btn
                    if (!e.target.classList.contains('add-btn')) {
                        openKeypad(
                            currentValue, 
                            field.type === 'metric',
                            field.type === 'time',
                            async (newValue) => {
                                entry[field.key] = newValue;
                                await saveData();
                                if (field.type === 'currency') {
                                    valEl.textContent = formatCurrency(newValue);
                                }
                                else {
                                    valEl.textContent = newValue;
                                }
                                renderDailyHero(entry);
                                renderWeekSummary();
                                showNotification(`${valEl.previousElementSibling?.textContent || 'Valor'} salvo!`, 'success');
                            }
                        );
                    }
                });

                // NOVO: Adiciona listener para o botão de somar
                const addBtn = btn.querySelector('.add-btn');
                if (addBtn) {
                    // Impede que o clique no botão de soma propague para o item da lista
                    addBtn.addEventListener('click', (e) => {
                        e.stopPropagation();
                        openKeypad(
                            Number(currentValue), // Ensure it's a number
                            false, // isMetric
                            false, // isTime
                            async (newValue) => {
                                entry[field.key] = newValue;
                                await saveData();
                                valEl.textContent = formatCurrencyRounded(newValue);
                                renderDailyHero(entry);
                                renderWeekSummary();
                                showNotification(`${field.key} salvo!`, 'success');
                            },
                            true // isSumMode
                        );
                    });
                }
            }
        });

        // --- Event Listeners para os botões de informação ---
        const btnMetaDiaria = document.getElementById('btn-metaDiaria');
        if (btnMetaDiaria) {
            btnMetaDiaria.addEventListener('click', () => {
                openInfoModal('Meta Diária', INFO_CONTENT_META_DIARIA);
            });
        }

        const btnKmEstimadoMeta = document.getElementById('btn-kmEstimadoMeta');
        if (btnKmEstimadoMeta) {
            btnKmEstimadoMeta.addEventListener('click', () => {
                openInfoModal('KM Estimado p/ Meta', INFO_CONTENT_KM_ESTIMADO_META);
            });
        }
        
        // Renderiza o card "Saldo do Dia" (Hero)
        renderDailyHero(entry);
        
        // Renderizar o novo resumo da semana
        renderWeekSummary();

        // Configurar os collapsibles
        setupCollapsibles();
    }

    // Renderiza o card "Saldo do Dia" (Hero)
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
            heroSaldoDiaEl.textContent = formatCurrency(saldoDiario);
        }
        if (heroReceitaDiaEl) {
            heroReceitaDiaEl.textContent = formatCurrency(totalGanhos);
        }
        if (heroDespesaDiaEl) {
            heroDespesaDiaEl.textContent = formatCurrency(totalDespesas);
        }
        if (heroKmDiaEl) {
            heroKmDiaEl.textContent = `${kmRodados > 0 ? kmRodados.toFixed(0) : 0} km`;
        }
    }

    // Renderiza o resumo da semana na aba "Dia a Dia"
    function renderWeekSummary() {
        const listEl = document.getElementById('week-summary-list');
        if (!listEl) return;
        listEl.innerHTML = '';

        const today = new Date(state.currentDate + 'T12:00:00');
        const dayOfWeek = today.getDay(); 
        const startOfWeek = new Date(today);
        startOfWeek.setDate(today.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1));

        const weekdays = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

        for (let i = 0; i < 7; i++) {
            const day = new Date(startOfWeek);
            day.setDate(startOfWeek.getDate() + i);
            const dateString = day.toISOString().split('T')[0];
            const entry = state.entries[dateString];

            const totalReceita = entry ? Object.keys(entry).filter(k => k.startsWith('ganhos')).reduce((acc, key) => acc + entry[key], 0) : 0;
            const despesaKeys = ['gasolina', 'gnv', 'eletroposto', 'alimentacao', 'pedagio', 'manutencao'];
            const totalDespesa = entry ? despesaKeys.reduce((acc, key) => acc + (entry[key] || 0), 0) : 0;

            const li = document.createElement('li');
            li.className = 'week-summary-item';
            if (dateString === state.currentDate) {
                li.classList.add('active');
            }

            li.innerHTML = `
                <div class="entry-info">
                    <span class="entry-title">${weekdays[i]}</span>
                    <span class="entry-category">${day.toLocaleDateString('pt-BR', {day: '2-digit', month: '2-digit'})}</span>
                </div>
                <div class="week-summary-actions">
                    <span class="entry-value success">${formatCurrency(totalReceita)}</span>
                    <span class="entry-value danger">${formatCurrency(totalDespesa)}</span>
                    <button class="btn-icon btn-edit-day" data-date="${dateString}">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-pencil">
                            <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>
                            <path d="m15 5 4 4"/>
                        </svg>
                    </button>
                </div>
            `;

            li.querySelector('.btn-edit-day').addEventListener('click', (e) => {
                e.stopPropagation();
                state.currentDate = e.currentTarget.dataset.date;
                renderDiario();
                window.scrollTo({ top: 0, behavior: 'smooth' });
            });

            listEl.appendChild(li);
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
            if (valueEl) {
                valueEl.textContent = config.format(currentValue);
            }

            if (buttonEl) {
                buttonEl.onclick = () => {
                    openKeypad(
                        currentValue, 
                        config.isMetric, 
                        false, 
                        (newValue) => {
                            state.settings[config.key] = newValue;
                            if (valueEl) {
                                valueEl.textContent = config.format(newValue);
                            }
                        }
                    );
                };
            }
        }

        document.getElementById('settings-confirm').onclick = saveSettings;
        document.getElementById('settings-cancel').onclick = closeSettingsModal;
        document.getElementById('settings-manual').onclick = () => {
            closeSettingsModal();
            openManualModal();
        };

        document.getElementById('btn-export-json').onclick = exportDataToJson;
        document.getElementById('btn-import-json').onclick = importDataFromJson;
        document.getElementById('btn-export-csv').onclick = exportDataToCsv;
        document.getElementById('btn-logout').onclick = () => {
            auth.signOut();
            closeSettingsModal();
            showNotification('Desconectado com sucesso!', 'info');
        };

        modal.style.display = 'flex';
    }

    function openManualModal() {
        const modal = document.getElementById('manual-modal');
        if (modal) {
            modal.style.display = 'flex';
            document.getElementById('manual-close').onclick = closeManualModal;
        }
    }

    function closeManualModal() {
        const modal = document.getElementById('manual-modal');
        if (modal) {
            modal.style.display = 'none';
        }
    }

    // --- Funções do Modal de Informação ---
    function openInfoModal(title, contentHtml) {
        if (!infoModal.modal) return;
        infoModal.title.textContent = title;
        infoModal.content.innerHTML = contentHtml;
        infoModal.modal.style.display = 'flex';
        infoModal.closeBtn.onclick = closeInfoModal;
    }

    function closeInfoModal() {
        if (infoModal.modal) {
            infoModal.modal.style.display = 'none';
        }
    }

    function closeSettingsModal() {
        const modal = document.getElementById('settings-modal');
        if (modal) {
            modal.style.display = 'none';
        }
    }

    async function saveSettings() {
        await saveData();
        closeSettingsModal();
        showNotification('Configurações salvas!', 'success');
        if (state.currentPage === 'diario') {
            renderDiario();
        }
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

        let formValues = {
            unica: { value: 0 },
            recorrente: { value: 0 },
            parcelada: { value: 0, installments: 0 }
        };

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
            unicaDateBtn.addEventListener('click', () => {
                try { unicaDateInput.showPicker(); } catch (error) { unicaDateInput.click(); }
            });
            unicaDateInput.addEventListener('change', () => {
                unicaDateBtn.textContent = formatDateForButton(unicaDateInput.value);
            });
        }

        if (recorrenteDateBtn) {
            recorrenteDateBtn.textContent = formatDateForButton(today);
            recorrenteDateBtn.addEventListener('click', () => {
                try { recorrenteDateInput.showPicker(); } catch (error) { recorrenteDateInput.click(); }
            });
            recorrenteDateInput.addEventListener('change', () => {
                recorrenteDateBtn.textContent = formatDateForButton(recorrenteDateInput.value);
            });
        }

        if (parceladaDateBtn) {
            parceladaDateBtn.textContent = formatDateForButton(today);
            parceladaDateBtn.addEventListener('click', () => {
                try { parceladaDateInput.showPicker(); } catch (error) { parceladaDateInput.click(); }
            });
            parceladaDateInput.addEventListener('change', () => {
                parceladaDateBtn.textContent = formatDateForButton(parceladaDateInput.value);
            });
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
                if (e.target.value === 'total') {
                    parceladaValueLabel.textContent = 'Valor Total (R$)';
                } else {
                    parceladaValueLabel.textContent = 'Valor da Parcela (R$)';
                }
            });
        });

        const setupCurrencyKeypad = (input, typeKey) => {
            input.addEventListener('click', () => {
                openKeypad(formValues[typeKey].value, false, false, (newValue) => {
                    formValues[typeKey].value = newValue;
                    input.value = formatCurrency(newValue);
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

        form.onsubmit = async (e) => { // Usar onsubmit para evitar múltiplos listeners
            e.preventDefault();
            const id = expenseIdInput.value; // ID agora pode ser string do Firestore
            const isEditing = !!id;
            const nome = nomeInput.value.trim();
            
            if (!nome) {
                showNotification("A descrição é obrigatória.", "error");
                return;
            }

            const selectedType = document.querySelector('input[name="expense-type"]:checked').value;
            let expenseData = { nome };

            if (selectedType === 'unica') {
                const valor = formValues.unica.value;
                const data = unicaDateInput.value;
                if (valor <= 0 || !data) {
                    showNotification("Preencha Valor e Data para despesa Única.", "error");
                    return;
                }
                expenseData = { ...expenseData, tipo: 'parcelada', valor, parcelas: 1, dataInicio: data };
            } else if (selectedType === 'recorrente') {
                const valor = formValues.recorrente.value;
                const data = recorrenteDateInput.value;
                if (valor <= 0 || !data) {
                    showNotification("Preencha Valor e Data de Início para despesa Recorrente.", "error");
                    return;
                }
                expenseData = { ...expenseData, tipo: 'recorrente', valor, parcelas: 0, dataInicio: data };
            } else if (selectedType === 'parcelada') {
                let valorParcela = formValues.parcelada.value;
                const parcelas = formValues.parcelada.installments;
                const data = parceladaDateInput.value;
                const tipoValor = document.querySelector('input[name="parcelada-tipo-valor"]:checked').value;

                if (valorParcela <= 0 || parcelas <= 0 || !data) {
                    showNotification("Preencha Valor, Nº de Parcelas e Data para despesa Parcelada.", "error");
                    return;
                }

                if (tipoValor === 'total') {
                    valorParcela = valorParcela / parcelas;
                }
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
                await loadFixedExpenses(); // Recarrega as despesas fixas do Firestore
            } catch (error) {
                console.error("Erro ao salvar despesa fixa no Firestore:", error);
                showNotification("Erro ao salvar despesa.", "error");
            }
            
            // Limpeza manual do formulário para evitar apagar datas ocultas
            nomeInput.value = '';
            expenseIdInput.value = '';
            form.querySelector('button[type="submit"]').textContent = "Salvar Despesa";

                        formValues.unica.value = 0;
            formValues.recorrente.value = 0;
            formValues.parcelada.value = 0;
            formValues.parcelada.installments = 0;
            unicaValueInput.value = '';
            recorrenteValueInput.value = '';
            parceladaValueInput.value = '';
            parceladaInstallmentsInput.value = '';
            
            const today = new Date().toISOString().split('T')[0];
            unicaDateInput.value = today;
            recorrenteDateInput.value = today;
            parceladaDateInput.value = today;
            if(unicaDateBtn) unicaDateBtn.textContent = formatDateForButton(today);
            if(recorrenteDateBtn) recorrenteDateBtn.textContent = formatDateForButton(today);
            if(parceladaDateBtn) parceladaDateBtn.textContent = formatDateForButton(today);

            document.querySelector('input[name="expense-type"][value="unica"]').checked = true;
            allFields.forEach(fieldDiv => {
                fieldDiv.style.display = (fieldDiv.dataset.type === 'unica') ? 'block' : 'none';
            });

            renderSavedFixedExpenses(savedListEl, formElements);
            renderMonthlySummary();
        };

        renderSavedFixedExpenses(savedListEl, formElements);
        renderMonthlySummary();
    }

    function populateFormForEdit(id, formElements) {
        const despesa = state.despesasFixas.find(d => d.id === id);
        if (!despesa) return;

        const { 
            form, nomeInput, expenseIdInput, allFields, 
            unicaValueInput, unicaDateInput, unicaDateBtn,
            recorrenteValueInput, recorrenteDateInput, recorrenteDateBtn,
            parceladaValueInput, parceladaInstallmentsInput, parceladaDateInput, parceladaDateBtn,
            formValues 
        } = formElements;

        expenseIdInput.value = despesa.id; // Usa o ID do Firestore
        nomeInput.value = despesa.nome;

        let tipo = despesa.tipo;
        if (tipo === 'parcelada' && despesa.parcelas === 1) {
            tipo = 'unica';
        }

        document.querySelector(`input[name="expense-type"][value="${tipo}"]`).checked = true;
        allFields.forEach(fieldDiv => {
            fieldDiv.style.display = (fieldDiv.dataset.type === tipo) ? 'block' : 'none';
        });

        if (tipo === 'unica') {
            formValues.unica.value = despesa.valor;
            unicaValueInput.value = formatCurrency(despesa.valor);
            unicaDateInput.value = despesa.dataInicio;
            if (unicaDateBtn) unicaDateBtn.textContent = formatDateForButton(despesa.dataInicio);
        } else if (tipo === 'recorrente') {
            formValues.recorrente.value = despesa.valor;
            recorrenteValueInput.value = formatCurrency(despesa.valor);
            recorrenteDateInput.value = despesa.dataInicio;
            if (recorrenteDateBtn) recorrenteDateBtn.textContent = formatDateForButton(despesa.dataInicio);
        } else if (tipo === 'parcelada') {
            formValues.parcelada.value = despesa.valor;
            formValues.parcelada.installments = despesa.parcelas;
            parceladaValueInput.value = formatCurrency(despesa.valor);
            parceladaInstallmentsInput.value = despesa.parcelas;
            parceladaDateInput.value = despesa.dataInicio;
            if (parceladaDateBtn) parceladaDateBtn.textContent = formatDateForButton(despesa.dataInicio);
        }

        // Garante que todas as datas sejam preenchidas para evitar erros na edição
        unicaDateInput.value = despesa.dataInicio;
        recorrenteDateInput.value = despesa.dataInicio;
        parceladaDateInput.value = despesa.dataInicio;
        if (unicaDateBtn) unicaDateBtn.textContent = formatDateForButton(despesa.dataInicio);
        if (recorrenteDateBtn) recorrenteDateBtn.textContent = formatDateForButton(despesa.dataInicio);
        if (parceladaDateBtn) parceladaDateBtn.textContent = formatDateForButton(despesa.dataInicio);

        form.querySelector('button[type="submit"]').textContent = "Atualizar Despesa";
        window.scrollTo({ top: 0, behavior: 'smooth' });
        nomeInput.focus();
    }

    async function deleteFixedExpense(id) {
        if (!state.userUid) {
            showNotification("Nenhum usuário logado. Não é possível excluir despesa.", "error");
            return;
        }
        try {
            await state.db.collection('users').doc(state.userUid).collection('despesasFixas').doc(id).delete();
            showNotification("Despesa excluída!", "success");
            await loadFixedExpenses(); // Recarrega as despesas fixas do Firestore
            renderDespesasFixas(); 
            if (state.currentPage === 'relatorios') {
                updateReport();
            }
        } catch (error) {
            console.error("Erro ao excluir despesa fixa do Firestore:", error);
            showNotification("Erro ao excluir despesa.", "error");
        }
    }
    
    // ====================================================== 
    // ATUALIZAÇÃO: Esta função foi modificada
    // ====================================================== 
    function renderSavedFixedExpenses(listElement, formElements) {
        listElement.innerHTML = '';
        if (state.despesasFixas.length === 0) {
            listElement.innerHTML = '<li class="empty-state">Nenhuma despesa salva.</li>';
            return;
        }

        state.despesasFixas.forEach(desp => {
            const li = document.createElement('li');
            li.className = 'monthly-expense-item'; 
            li.dataset.id = desp.id;
            
            const dataInicioLabel = new Date(desp.dataInicio + 'T12:00:00').toLocaleDateString('pt-BR');
            let tipoLabel;
            let parcelaInfo = '';
            let valorFormatado = formatCurrency(desp.valor);

            if (desp.tipo === 'recorrente') {
                tipoLabel = `Recorrente - Início: ${dataInicioLabel}`;
            } else if (desp.parcelas === 1) {
                tipoLabel = `Única - Data: ${dataInicioLabel}`;
            } else {
                const startDate = new Date(desp.dataInicio + 'T12:00:00');
                const today = new Date();
                
                const monthsElapsed = (today.getFullYear() - startDate.getFullYear()) * 12 + (today.getMonth() - startDate.getMonth());
                
                let currentInstallment = monthsElapsed;
                if (today.getDate() < startDate.getDate()) {
                    currentInstallment--;
                }
                currentInstallment++;

                currentInstallment = Math.max(1, Math.min(currentInstallment, desp.parcelas));

                const endDate = new Date(startDate);
                endDate.setMonth(startDate.getMonth() + desp.parcelas - 1);
                const endDateLabel = endDate.toLocaleDateString('pt-BR');

                tipoLabel = `Início: ${dataInicioLabel} - Término: ${endDateLabel}`;
                parcelaInfo = `Parcela ${currentInstallment}/${desp.parcelas}`;
            }

            li.innerHTML = `
                <div class="entry-info" style="align-items: baseline; justify-content: space-between;">
                    <div style="display: flex; flex-direction: column;">
                        <span class="entry-title">${desp.nome}</span>
                        <span class="entry-category" style="font-size: 12px; color: var(--text-secondary);">${parcelaInfo}</span>
                        <div class="expense-details" style="display: none;">
                            <span class="entry-category">${tipoLabel}</span>
                        </div>
                    </div>
                    <span class="entry-value danger" style="font-size: 16px;">${valorFormatado}</span>
                </div>
                <div class="monthly-expense-actions">
                    <button class="btn-icon btn-edit" data-id="${desp.id}">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-pencil">
                            <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>
                            <path d="m15 5 4 4"/>
                        </svg>
                    </button>
                    <button class="btn-icon btn-delete" data-id="${desp.id}">
                        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-trash-2">
                            <path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/>
                            <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>
                        </svg>
                    </button>
                </div>
            `;
            
            li.querySelector('.entry-info').addEventListener('click', () => {
                const details = li.querySelector('.expense-details');
                details.style.display = details.style.display === 'none' ? 'block' : 'none';
            });

            li.querySelector('.btn-edit').addEventListener('click', (e) => {
                e.stopPropagation(); 
                populateFormForEdit(desp.id, formElements);
            });

            li.querySelector('.btn-delete').addEventListener('click', (e) => {
                e.stopPropagation();
                if (confirm(`Tem certeza que deseja excluir a despesa "${desp.nome}"?`)) {
                    deleteFixedExpense(desp.id);
                }
            });

            listElement.appendChild(li);
        });
    }

    // ====================================================== 
    // 7. LÓGICA DO RESUMO MENSAL DE DESPESAS
    // ====================================================== 

    function renderMonthlySummary() {
        const unpaidList = document.getElementById('unpaid-expenses-list');
        const paidList = document.getElementById('paid-expenses-list');
        
        if (!unpaidList || !paidList) return;

        unpaidList.innerHTML = '';
        paidList.innerHTML = '';

        const today = new Date();
        const currentMonth = today.getMonth();
        const currentYear = today.getFullYear();
        const monthKey = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}`; // YYYY-MM

        const dueExpenses = [];
        state.despesasFixas.forEach(desp => {
            const startDate = new Date(desp.dataInicio + 'T12:00:00');
            let dueDate = null;

            if (desp.tipo === 'recorrente') {
                const startYear = startDate.getFullYear();
                const startMonth = startDate.getMonth();
                if (startYear < currentYear || (startYear === currentYear && startMonth <= currentMonth)) {
                    dueDate = new Date(currentYear, currentMonth, startDate.getDate());
                    if (dueDate.getMonth() !== currentMonth) {
                        dueDate = new Date(currentYear, currentMonth + 1, 0);
                    }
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

        const paidIds = state.paidExpenses[monthKey] || [];
        let unpaidCount = 0;
        let paidCount = 0;

        dueExpenses.sort((a, b) => a.dueDate - b.dueDate);

        dueExpenses.forEach(desp => {
            const isPaid = paidIds.includes(desp.id);
            const li = document.createElement('li');
            li.className = 'monthly-expense-item';
            
            const formattedDate = desp.dueDate.toLocaleDateString('pt-BR', {day: '2-digit', month: '2-digit'});
            const valorFormatado = formatCurrency(desp.valor);

            let parcelaInfo = '';
            if (desp.tipo === 'parcelada' && desp.parcelas > 1) {
                parcelaInfo = `Parcela ${desp.currentInstallment}/${desp.parcelas}`;
            }

            li.innerHTML = `
                <div class="entry-info" style="align-items: baseline; justify-content: space-between;">
                    <div style="display: flex; flex-direction: column;">
                        <span class="entry-title">${desp.nome}</span>
                        <span class="entry-category" style="font-size: 12px; color: var(--text-secondary);">${parcelaInfo}</span>
                        <div class="expense-details" style="display: none;">
                            <span class="entry-category">Vence em: ${formattedDate}</span>
                        </div>
                    </div>
                    <span class="entry-value danger" style="font-size: 16px;">${valorFormatado}</span>
                </div>
                <div class="monthly-expense-actions">
                    <button class="btn-pay ${isPaid ? 'paid' : ''}" data-id="${desp.id}" data-month="${monthKey}">
                        ${isPaid ? 'Paga' : 'Pagar'}
                    </button>
                </div>
            `;

            li.querySelector('.entry-info').addEventListener('click', () => {
                const details = li.querySelector('.expense-details');
                details.style.display = details.style.display === 'none' ? 'block' : 'none';
            });

            if (isPaid) {
                paidList.appendChild(li);
                paidCount++;
            } else {
                unpaidList.appendChild(li);
                unpaidCount++;
            }
        });

        if (unpaidCount === 0) {
            unpaidList.innerHTML = '<li class="empty-state">Nenhuma despesa a pagar este mês.</li>';
        }
        if (paidCount === 0) {
            paidList.innerHTML = '<li class="empty-state">Nenhuma despesa paga este mês.</li>';
        }

        document.querySelectorAll('.btn-pay').forEach(button => {
            button.onclick = async (e) => {
                const id = e.target.dataset.id;
                const month = e.target.dataset.month;
                await toggleExpensePaidStatus(id, month);
            };
        });
    }

    async function toggleExpensePaidStatus(expenseId, monthKey) {
        if (!state.paidExpenses[monthKey]) {
            state.paidExpenses[monthKey] = [];
        }

        const paidList = state.paidExpenses[monthKey];
        const index = paidList.indexOf(expenseId);

        if (index > -1) {
            paidList.splice(index, 1);
        } else {
            paidList.push(expenseId);
        }

        await saveData();
        renderMonthlySummary(); // Refresh the lists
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
            return date.toISOString().split('T')[0];
        };

        const today = new Date();
        const firstDayOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
        const lastDayOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0); 

        const initialStartDate = formatDateLocal(firstDayOfMonth);
        const initialEndDate = formatDateLocal(lastDayOfMonth); 

        startDateInput.value = initialStartDate;
        endDateInput.value = initialEndDate;
        startDateBtn.textContent = formatDateForButton(initialStartDate);
        endDateBtn.textContent = formatDateForButton(initialEndDate);

        [startDateBtn, endDateBtn].forEach(btn => {
            const input = btn === startDateBtn ? startDateInput : endDateInput;
            btn.addEventListener('click', () => {
                try { input.showPicker(); } catch (e) { input.click(); }
            });
        });

        [startDateInput, endDateInput].forEach(input => {
            input.addEventListener('change', () => {
                if (input === startDateInput) {
                    startDateBtn.textContent = formatDateForButton(input.value);
                } else {
                    endDateBtn.textContent = formatDateForButton(input.value);
                }
                updateReport();
            });
        });
        
        if (typeof Chart === 'undefined') {
            showNotification("Erro: Biblioteca de gráficos (Chart.js) não carregou.", "error");
            console.error("Chart.js não está definido.");
        } else {
            updateReport();
        }
    }

    function updateReport() {
        const startDate = new Date(document.getElementById('report-start-date').value + 'T00:00:00');
        const endDate = new Date(document.getElementById('report-end-date').value + 'T23:59:59');

        if (isNaN(startDate) || isNaN(endDate) || startDate > endDate) {
            showNotification("Período inválido.", "error");
            return;
        }

        let receitaBruta = 0;
        let despesasVariaveis = 0;
        let despesasFixasPeriodo = 0;
        let totalKm = 0;
        let totalHoras = 0;
        let despesaCombustivel = 0;
        let expenseBreakdown = {}; 
        let weekdayPerformance = { 0: {lucro:0, dias:0}, 1: {lucro:0, dias:0}, 2: {lucro:0, dias:0}, 3: {lucro:0, dias:0}, 4: {lucro:0, dias:0}, 5: {lucro:0, dias:0}, 6: {lucro:0, dias:0} };
        let daysWorked = 0;

        for (let d = new Date(startDate); d <= endDate; d.setDate(d.getDate() + 1)) {
            const dateString = d.toISOString().split('T')[0];
            const entry = state.entries[dateString];

            if (entry) {
                const diaReceita = Object.keys(entry).filter(k => k.startsWith('ganhos')).reduce((acc, key) => acc + entry[key], 0);
                const despesaKeys = ['gasolina', 'gnv', 'eletroposto', 'alimentacao', 'pedagio', 'manutencao'];
                const diaDespesaVariavel = despesaKeys.reduce((acc, key) => acc + (entry[key] || 0), 0);
                const diaKm = (entry.kmFinal || 0) - (entry.kmInicial || 0);
                const diaHoras = calculateHours(entry.horaInicial, entry.horaFinal);

                if (diaKm > 0 || diaReceita > 0) {
                    daysWorked++;
                }

                receitaBruta += diaReceita;
                despesasVariaveis += diaDespesaVariavel;
                totalKm += diaKm > 0 ? diaKm : 0;
                totalHoras += diaHoras;

                const diaCombustivel = (entry.gasolina || 0) + (entry.gnv || 0) + (entry.eletroposto || 0);
                despesaCombustivel += diaCombustivel;
                expenseBreakdown['Combustível'] = (expenseBreakdown['Combustível'] || 0) + diaCombustivel;
                expenseBreakdown['Alimentação'] = (expenseBreakdown['Alimentação'] || 0) + (entry.alimentacao || 0);
                expenseBreakdown['Manutenção'] = (expenseBreakdown['Manutenção'] || 0) + (entry.manutencao || 0);
                expenseBreakdown['Pedágio/Outros'] = (expenseBreakdown['Pedágio/Outros'] || 0) + (entry.pedagio || 0);

                const dayOfWeek = d.getDay(); 
                weekdayPerformance[dayOfWeek].lucro += (diaReceita - diaDespesaVariavel);
                if (diaHoras > 0 || diaReceita > 0) {
                    weekdayPerformance[dayOfWeek].dias++;
                }
            }
        }

        state.despesasFixas.forEach(desp => {
            const expenseName = desp.nome || 'Despesa Fixa';
            if (desp.tipo === 'recorrente') {
                const expenseStartDate = new Date(desp.dataInicio + 'T00:00:00');
                const dailyValue = desp.valor / 30; 
                const start = new Date(Math.max(startDate, expenseStartDate));
                const end = endDate;
                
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

        const despesaTotal = despesasVariaveis + despesasFixasPeriodo;
        const lucroLiquido = receitaBruta - despesaTotal;

        const custoKm = totalKm > 0 ? despesaTotal / totalKm : 0;
        const receitaKm = totalKm > 0 ? receitaBruta / totalKm : 0; // Alterado para Receita Bruta por KM
        const lucroHora = totalHoras > 0 ? lucroLiquido / totalHoras : 0;
        const taxaCombustivel = receitaBruta > 0 ? (despesaCombustivel / receitaBruta) * 100 : 0;
        const mediaLucroDiario = daysWorked > 0 ? lucroLiquido / daysWorked : 0;
        const pontoEquilibrio = mediaLucroDiario > 0 ? despesasFixasPeriodo / mediaLucroDiario : 0;

        document.getElementById('report-receita-bruta').textContent = formatCurrency(receitaBruta);
        document.getElementById('report-despesa-total').textContent = formatCurrency(despesaTotal);
        document.getElementById('report-lucro-liquido').textContent = formatCurrency(lucroLiquido);
        document.getElementById('report-total-km').textContent = `${totalKm.toFixed(0)} km`;
        document.getElementById('report-custo-km').textContent = formatCurrency(custoKm);
        document.getElementById('report-receita-km').textContent = formatCurrency(receitaKm);
        document.getElementById('report-lucro-hora').textContent = `${formatCurrency(lucroHora)}/h`;
        document.getElementById('report-taxa-combustivel').textContent = `${taxaCombustivel.toFixed(1)}%`;
        document.getElementById('report-ponto-equilibrio').textContent = `${pontoEquilibrio.toFixed(1)} dias`;

        renderWeekdayChart(weekdayPerformance);
        renderExpensePieChart(expenseBreakdown);
        setupCollapsibles();
    }

    function calculateHours(start, end) {
        if (!start || !end || start === "00:00" && end === "00:00") return 0;
        try {
            const [h1, m1] = start.split(':').map(Number);
            const [h2, m2] = end.split(':').map(Number);
            let diff = (h2 * 60 + m2) - (h1 * 60 + m1);
            if (diff < 0) { // Lida com virada de noite (ex: 22:00 às 02:00)
                diff += 24 * 60;
            }
            return diff > 0 ? diff / 60 : 0;
        } catch (e) {
            return 0;
        }
    }

    function renderWeekdayChart(data) {
        const container = document.getElementById('report-weekday-chart-container');
        if (!container) return;
        container.innerHTML = '<canvas></canvas>';
        const ctx = container.querySelector('canvas').getContext('2d');

        if (state.chartInstances.weekdayChart) {
            state.chartInstances.weekdayChart.destroy();
        }

        const labels = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
        const chartData = labels.map((_, i) => {
            const day = data[i];
            return day.dias > 0 ? day.lucro / day.dias : 0; // Média de lucro
        });

        // --- INÍCIO DA ATUALIZAÇÃO ---
        // Lê a cor primária (Azul para Lucro) do CSS
        const primaryColor = getThemeColor('--accent-primary');
        // Adiciona 70% de opacidade ('B3' em hexadecimal)
        const primaryColorTransparent = primaryColor + 'B3'; 

        // Cores dos textos e grelha (padrão iOS Dark)
        const gridColor = 'rgba(112, 112, 112, 0.2)';
        const textColor = 'rgba(235, 235, 245, 0.6)';

        state.chartInstances.weekdayChart = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [{
                    label: 'Média de Lucro por Dia',
                    data: chartData,
                    backgroundColor: primaryColorTransparent, // Cor dinâmica
                    borderColor: primaryColor,               // Cor dinâmica
                    borderWidth: 1
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: { 
                    y: { 
                        beginAtZero: true,
                        ticks: { color: textColor },
                        grid: { color: gridColor }
                    },
                    x: {
                        ticks: { color: textColor },
                        grid: { display: false }
                    }
                },
                plugins: { legend: { labels: { color: textColor } } }
            }
        });
        // --- FIM DA ATUALIZAÇÃO ---
    }

    function renderExpensePieChart(data) {
        const container = document.getElementById('report-expense-pie-chart-container');
        if (!container) return;
        container.innerHTML = '<canvas></canvas>';
        const ctx = container.querySelector('canvas').getContext('2d');

        if (state.chartInstances.expensePieChart) {
            state.chartInstances.expensePieChart.destroy();
        }

        const labels = Object.keys(data).filter(k => data[k] > 0);
        const chartData = Object.values(data).filter(v => v > 0);

        // --- INÍCIO DA ATUALIZAÇÃO ---
        // Define uma paleta de cores para o gráfico de despesas lendo o CSS
        // Prioriza cores de "alerta" (Vermelho, Laranja)
        const expensePalette = [
            getThemeColor('--accent-red'),      // Vermelho Sistema
            getThemeColor('--accent-orange'),   // Laranja Sistema
            getThemeColor('--accent-teal'),     // Teal Sistema
            getThemeColor('--accent-indigo'),   // Indigo Sistema
            getThemeColor('--accent-primary'),  // Azul Sistema
            getThemeColor('--accent-green')     // Verde Sistema (para variedade)
        ];
        
        // Cores dos textos (padrão iOS Dark)
        const textColor = 'rgba(235, 235, 245, 0.6)';

        state.chartInstances.expensePieChart = new Chart(ctx, {
            type: 'pie',
            data: {
                labels: labels,
                datasets: [{
                    data: chartData,
                    backgroundColor: expensePalette // Usa a paleta dinâmica
                }]
            },
            options: { 
                responsive: true, 
                maintainAspectRatio: false,
                plugins: {
                    legend: { 
                        position: 'bottom',
                        labels: { color: textColor } 
                    }
                }
            }
        });
        // --- FIM DA ATUALIZAÇÃO ---
    }

    // ====================================================== 
    // 9. LÓGICA DO TECLADO NUMÉRICO (KEYPAD)
    // ====================================================== 

    function setupKeypadListeners() {
        keypad.grid.addEventListener('click', (e) => {
            const key = e.target.dataset.key;
            if (!key) return;

            if (key === 'C') {
                keypad.currentValue = "0";
            } else if (key === 'add') {
                const valueToAdd = (parseInt(keypad.currentValue, 10) || 0) / 100;
                if (valueToAdd > 0) {
                    keypad.sumValues.push(valueToAdd);
                    keypad.currentValue = ""; // Clear current input after adding
                    showNotification(`${formatCurrency(valueToAdd)} adicionado.`, 'info');
                }
            } else if (key === '.' && keypad.isMetric) {
                 if (!keypad.currentValue.includes('.')) {
                    keypad.currentValue += '.';
                }
            } else if (!isNaN(parseInt(key))) { // É um número
                if (keypad.isTime) {
                    if (keypad.currentValue === "0") keypad.currentValue = "";
                    let tempValue = keypad.currentValue + key;
                    if (tempValue.length > 4) tempValue = tempValue.slice(-4); // Pega os últimos 4
                    keypad.currentValue = tempValue;
                } else if (keypad.isMetric) {
                    if (keypad.currentValue === "0" && key !== '0' && !keypad.currentValue.includes('.')) {
                        keypad.currentValue = key;
                    } else {
                        keypad.currentValue += key;
                    }
                } else { // É monetário
                    keypad.currentValue += key; // Append number
                }
            }
            updateKeypadDisplay();
        });

        keypad.btnConfirm.addEventListener('click', () => {
            let finalValue;
            if (keypad.isSumMode) {
                const lastValue = (parseInt(keypad.currentValue, 10) || 0) / 100;
                if (lastValue > 0) {
                    keypad.sumValues.push(lastValue);
                }
                // Sum original value + all values added in keypad
                finalValue = keypad.originalValue + keypad.sumValues.reduce((a, b) => a + b, 0);
            } else if (keypad.isMetric) {
                finalValue = parseFloat(keypad.currentValue) || 0;
            } else if (keypad.isTime) {
                const val = keypad.currentValue.padStart(4, '0');
                const h = val.substring(0, 2);
                const m = val.substring(2, 4);

                if (parseInt(h, 10) > 23 || parseInt(m, 10) > 59) {
                    showNotification('Hora inválida (00:00 a 23:59).', 'error');
                    return; 
                }
                finalValue = `${h}:${m}`;
            } else {
                finalValue = (parseInt(keypad.currentValue, 10) || 0) / 100;
            }
            
            if (keypad.saveCallback) {
                keypad.saveCallback(finalValue);
            }
            closeKeypad();
        });

        keypad.btnCancel.addEventListener('click', () => {
            closeKeypad();
        });
    }

    function openKeypad(initialValue, isMetric = false, isTime = false, saveCallback, isSumMode = false) {
        keypad.isMetric = isMetric;
        keypad.isTime = isTime;
        keypad.saveCallback = saveCallback;
        keypad.isSumMode = isSumMode;
        keypad.sumValues = []; // Limpa os valores da soma
        keypad.originalValue = parseFloat(initialValue || 0); // Store original value

        const normalDisplay = document.getElementById('keypad-display');
        const timeDisplay = document.getElementById('keypad-display-time');
        const decimalBtn = document.getElementById('keypad-decimal');
        const addBtn = document.getElementById('keypad-add-btn');

        // Add a new display element for the running total in sum mode
        let sumDisplay = document.getElementById('keypad-sum-display');
        if (!sumDisplay) {
            sumDisplay = document.createElement('div');
            sumDisplay.id = 'keypad-sum-display';
            sumDisplay.style.fontSize = '20px';
            sumDisplay.style.color = 'var(--text-secondary)';
            sumDisplay.style.textAlign = 'right';
            sumDisplay.style.marginBottom = '5px';
            keypad.modal.querySelector('.keypad-container').insertBefore(sumDisplay, normalDisplay);
        }


        if (isTime) {
            keypad.currentValue = (initialValue || "00:00").replace(':', '');
            normalDisplay.style.display = 'none';
            timeDisplay.style.display = 'flex';
            decimalBtn.style.visibility = 'hidden';
            addBtn.style.display = 'none';
            sumDisplay.style.display = 'none'; // Hide sum display for time
        } else if (isMetric) {
            keypad.currentValue = String(initialValue || "0");
            normalDisplay.style.display = 'block';
            timeDisplay.style.display = 'none';
            decimalBtn.style.visibility = 'visible';
            addBtn.style.display = 'none';
            sumDisplay.style.display = 'none'; // Hide sum display for metric
        } else { // currency
            keypad.currentValue = ""; // Start blank for new input
            normalDisplay.style.display = 'block';
            timeDisplay.style.display = 'none';
            decimalBtn.style.visibility = 'hidden';
            if (isSumMode) {
                addBtn.style.display = 'block';
                sumDisplay.style.display = 'block'; // Show sum display for sum mode
            } else {
                addBtn.style.display = 'none';
                sumDisplay.style.display = 'none'; // Hide sum display for normal currency
                keypad.currentValue = String(Math.round((initialValue || 0) * 100));
            }
        }

        updateKeypadDisplay();
        keypad.modal.style.display = 'flex';
    }

    function closeKeypad() {
        keypad.modal.style.display = 'none';
        keypad.currentValue = "0";
        keypad.saveCallback = null; 
        keypad.isSumMode = false;
        keypad.sumValues = [];
    }

    function updateKeypadDisplay() {
        const sumDisplay = document.getElementById('keypad-sum-display');

        if (keypad.isTime) {
            const h = keypad.currentValue.padStart(4, '0').substring(0, 2);
            const m = keypad.currentValue.padStart(4, '0').substring(2, 4);
            document.getElementById('keypad-time-h').textContent = h;
            document.getElementById('keypad-time-m').textContent = m;
        } else if (keypad.isMetric) {
            keypad.display.textContent = keypad.currentValue;
        } else { // currency
            const currentInputVal = (parseInt(keypad.currentValue, 10) || 0) / 100;
            keypad.display.textContent = formatCurrency(currentInputVal);

            if (keypad.isSumMode && sumDisplay) {
                const runningTotal = keypad.originalValue + keypad.sumValues.reduce((a, b) => a + b, 0) + currentInputVal;
                sumDisplay.textContent = `Total: ${formatCurrency(runningTotal)}`;
            }
        }
    }

    // ====================================================== 
    // 10. FUNÇÕES UTILITÁRIAS
    // ====================================================== 

    /**
     * DOCUMENTAÇÃO (NovaFunção): getThemeColor
     * Busca o valor de uma variável de cor do CSS (:root).
     * Isso permite que os gráficos do Chart.js usem a paleta 
     * definida no style.css dinamicamente.
     * @param {string} variableName - O nome da variável CSS (ex: '--accent-red').
     * @returns {string} - O valor da cor (ex: '#FF453A').
     */
    function getThemeColor(variableName) {
        try {
            // Lê o valor da variável CSS do :root (definido no style.css)
            return getComputedStyle(document.documentElement).getPropertyValue(variableName).trim();
        } catch (e) {
            console.error(`Erro ao ler a cor: ${variableName}`, e);
            // Retorna uma cor padrão em caso de falha
            return '#EBEBF599'; // Cor --text-secondary
        }
    }

    function formatCurrency(value) {
        if (isNaN(value)) value = 0;
        return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    }

    function showNotification(message, type = 'info') {
        notification.textContent = message;
        notification.className = `notification show ${type}`;
        setTimeout(() => {
            notification.className = 'notification';
        }, 3000);
    }

    // ====================================================== 
    // 11. IMPORTAÇÃO E EXPORTAÇÃO DE DADOS (JSON/CSV)
    // ====================================================== 

    function exportDataToJson() {
        const data = {
            entries: state.entries,
            despesasFixas: state.despesasFixas,
            settings: state.settings,
            paidExpenses: state.paidExpenses
        };
        const jsonString = JSON.stringify(data, null, 2);
        const blob = new Blob([jsonString], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `diario_de_bordo_backup_${new Date().toISOString().split('T')[0]}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showNotification('Backup JSON exportado!', 'success');
    }

    async function importDataFromJson() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'application/json';
        input.onchange = e => {
            const file = e.target.files[0];
            if (!file) return;

            const reader = new FileReader();
            reader.onload = async e => {
                try {
                    const data = JSON.parse(e.target.result);
                    if (data.entries && data.despesasFixas && data.settings) {
                        state.entries = data.entries;
                        state.despesasFixas = data.despesasFixas;
                        state.settings = { ...state.settings, ...data.settings };
                        state.paidExpenses = data.paidExpenses || {}; // Garante compatibilidade
                        await saveData();
                        await saveFixedExpenses(); // NOVO: Salva as despesas fixas importadas
                        await loadFixedExpenses(); // Recarrega as despesas fixas para atualizar IDs
                        showNotification('Backup restaurado com sucesso!', 'success');
                        navigate(state.currentPage);
                        closeSettingsModal();
                    } else {
                        showNotification('Arquivo de backup inválido.', 'error');
                    }
                } catch (err) {
                    console.error("Erro ao importar JSON:", err);
                    showNotification('Erro ao ler o arquivo de backup.', 'error');
                }
            };
            reader.readAsText(file);
        };
        input.click();
    }

    function exportDataToCsv() {
        let csvContent = "data:text/csv;charset=utf-8,";
        csvContent += "Data,KM Inicial,KM Final,KM Rodados,Hora Inicial,Hora Final,Horas Trabalhadas,Receita Bruta,Despesa Variável,Saldo Diário\n";

        Object.keys(state.entries).sort().forEach(dateString => {
            const entry = state.entries[dateString];
            if (!entry) return;

            const kmRodados = (entry.kmFinal || 0) - (entry.kmInicial || 0);
            const horasTrabalhadas = calculateHours(entry.horaInicial, entry.horaFinal);
            const receitaBruta = Object.keys(entry).filter(k => k.startsWith('ganhos')).reduce((acc, key) => acc + entry[key], 0);
            const despesaKeys = ['gasolina', 'gnv', 'eletroposto', 'alimentacao', 'pedagio', 'manutencao'];
            const despesaVariavel = despesaKeys.reduce((acc, key) => acc + (entry[key] || 0), 0);
            const saldoDiario = receitaBruta - despesaVariavel;

            const row = [
                dateString,
                entry.kmInicial || 0,
                entry.kmFinal || 0,
                kmRodados > 0 ? kmRodados.toFixed(0) : 0,
                entry.horaInicial || "00:00",
                entry.horaFinal || "00:00",
                horasTrabalhadas.toFixed(2),
                receitaBruta.toFixed(2),
                despesaVariavel.toFixed(2),
                saldoDiario.toFixed(2)
            ].join(",");
            csvContent += row + "\n";
        });

        const encodedUri = encodeURI(csvContent);
        const a = document.createElement('a');
        a.href = encodedUri;
        a.download = `diario_de_bordo_relatorio_${new Date().toISOString().split('T')[0]}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        showNotification('Relatório CSV exportado!', 'success');
    }

    // ====================================================== 
    // 12. FUNCIONALIDADE DE COLAPSO
    // ====================================================== 

    function setupCollapsibles() {
        document.querySelectorAll('.collapsible-header').forEach(header => {
            // Remove listener antigo para evitar duplicação
            header.removeEventListener('click', toggleCollapsible); 
            header.addEventListener('click', toggleCollapsible);
            
            const targetId = header.dataset.target;
            const content = document.getElementById(targetId);

            if (content) {
                // Define o estado inicial com base no localStorage
                const isCollapsed = localStorage.getItem(`collapsible-${targetId}`) === 'true';
                const collapseBtn = header.querySelector('.collapse-btn');
                
                content.style.display = isCollapsed ? 'none' : 'block';
                if (collapseBtn) {
                    collapseBtn.classList.toggle('is-collapsed', isCollapsed);
                }
            }
        });
    }

    function toggleCollapsible(event) {
        // Encontra o header, mesmo que o clique seja no ícone ou texto
        const header = event.currentTarget.closest('.collapsible-header');
        if (!header) return;
        
        const targetId = header.dataset.target;
        const content = document.getElementById(targetId);

        if (content) {
            const isCurrentlyCollapsed = content.style.display === 'none';
            const collapseBtn = header.querySelector('.collapse-btn');
            
            if (isCurrentlyCollapsed) {
                content.style.display = 'block';
                if (collapseBtn) collapseBtn.classList.remove('is-collapsed');
                localStorage.setItem(`collapsible-${targetId}`, 'false');
            } else {
                content.style.display = 'none';
                if (collapseBtn) collapseBtn.classList.add('is-collapsed');
                localStorage.setItem(`collapsible-${targetId}`, 'true');
            }
        }
    }

    // ====================================================== 
    // 13. INICIAR APLICAÇÃO
    // ====================================================== 
    // init(); // Removido: agora é chamado após o login do Firebase

}); // <-- Fechamento do DOMContentLoaded
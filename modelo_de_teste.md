# Modelo de Teste - Direção Certa

Este documento apresenta um cenário de teste com dados fictícios para o aplicativo "Direção Certa". O objetivo é cadastrar esses dados no sistema e comparar os resultados calculados pelo aplicativo com os resultados esperados detalhados abaixo.

## Cenário de Teste

- **Motorista:** João da Silva
- **Período de Análise:** 10/11/2025 a 12/11/2025 (3 dias)
- **Relatório Gerado Para:** Mês de Novembro de 2025

---

## 1. Dados de Entrada (Inputs)

### 1.1. Configurações Iniciais

| Campo | Valor Fictício |
| :--- | :--- |
| Meta de Ganhos (Líquido) | R$ 4.400,00 |
| Dias Trabalhados no Mês | 22 |
| Valor Mínimo por KM | R$ 2,50 |
| Consumo (KM/L) | 10 |
| Preço do Combustível | R$ 5,00 |

### 1.2. Despesas Fixas (Aba "Despesas")

| Descrição | Tipo | Valor | Data de Início / 1ª Parcela |
| :--- | :--- | :--- | :--- |
| Aluguel do Carro | Recorrente | R$ 1.500,00 (mensal) | 01/11/2025 |
| Seguro | Parcelada | R$ 300,00 (por parcela) | 05/11/2025 (4 parcelas) |

### 1.3. Registros Diários (Aba "Dia a Dia")

#### Dia 1: 10/11/2025 (segunda-feira)

| Campo | Valor Fictício |
| :--- | :--- |
| KM Inicial | 10000 |
| KM Final | 10200 |
| Hora Inicial | 08:00 |
| Hora Final | 18:00 |
| Ganhos Uber | R$ 250,00 |
| Ganhos 99 | R$ 150,00 |
| Gasolina | R$ 100,00 |
| Alimentação | R$ 30,00 |

#### Dia 2: 11/11/2025 (terça-feira)

| Campo | Valor Fictício |
| :--- | :--- |
| KM Inicial | 10200 |
| KM Final | 10450 |
| Hora Inicial | 09:00 |
| Hora Final | 19:00 |
| Ganhos Uber | R$ 300,00 |
| Ganhos 99 | R$ 200,00 |
| Gasolina | R$ 125,00 |
| Alimentação | R$ 35,00 |
| Pedágio | R$ 10,00 |

#### Dia 3: 12/11/2025 (quarta-feira)

| Campo | Valor Fictício |
| :--- | :--- |
| KM Inicial | 10450 |
| KM Final | 10600 |
| Hora Inicial | 08:30 |
| Hora Final | 17:30 |
| Ganhos Uber | R$ 180,00 |
| Ganhos Ligacoop | R$ 120,00 |
| Gasolina | R$ 75,00 |
| Alimentação | R$ 25,00 |

---

## 2. Resultados Esperados (Aba "Relatórios")

Os cálculos a seguir consideram o **período do relatório como o mês inteiro de Novembro de 2025**, utilizando os dados dos 3 dias trabalhados.

### 2.1. Resumo do Período

| Métrica | Resultado Esperado | Fórmula / Observação |
| :--- | :--- | :--- |
| **Faturamento Total** | **R$ 1.200,00** | Soma de todos os ganhos (400 + 500 + 300) |
| **Custo Total** | **R$ 2.200,00** | Desp. Variáveis (400) + Desp. Fixas (1800) |
| **Saldo após Custos Variáveis** | **R$ 800,00** | Faturamento (1200) - Desp. Variáveis (400) |
| **Resultado Líquido** | **-R$ 1.000,00** | Faturamento (1200) - Custo Total (2200) |

**Detalhamento dos Custos:**
- **Despesas Variáveis:** R$ 400,00 (Soma de Gasolina, Alimentação e Pedágio dos 3 dias)
- **Despesas Fixas (no mês):** R$ 1.800,00 (Aluguel de R$ 1500 + 1 parcela do Seguro de R$ 300)

### 2.2. Métricas de Desempenho

| Métrica | Resultado Esperado | Fórmula / Observação |
| :--- | :--- | :--- |
| **Total KM Rodados** | **600 km** | (200 + 250 + 150) |
| **Custo por KM** | **R$ 3,67** | Custo Total (2200) / KM Rodados (600) |
| **Lucro por KM** | **-R$ 1,67** | Resultado Líquido (-1000) / KM Rodados (600) |
| **Receita por KM** | **R$ 1,33** | Saldo após Custos Var. (800) / KM Rodados (600) |
| **Lucro por Hora** | **-R$ 34,48/h** | Resultado Líquido (-1000) / Horas Trab. (29) |
| **Receita por Hora** | **R$ 27,59/h** | Saldo após Custos Var. (800) / Horas Trab. (29) |
| **Receita Diária Média** | **R$ 400,00** | Faturamento Total (1200) / Dias Trab. (3) |
| **Lucro Diário Médio** | **-R$ 333,33** | Resultado Líquido (-1000) / Dias Trab. (3) |
| **Taxa de Combustível** | **25%** | (Gasto Combustível (300) / Faturamento (1200)) * 100 |
| **Ponto de Equilíbrio** | **0 dias** | Como o lucro é negativo, o resultado deve ser 0. |

**Detalhamento de Métricas Base:**
- **Total de Horas Trabalhadas:** 29 horas (10h + 10h + 9h)
- **Dias Trabalhados:** 3

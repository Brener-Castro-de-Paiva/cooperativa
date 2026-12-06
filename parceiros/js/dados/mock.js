
/*
 * COJURIS — DADOS DE DEMONSTRAÇÃO
 * Arquivo: parceiros/js/dados/mock.js
 *
 * Exclusivamente para desenvolvimento visual.
 * Não contém dados de usuários reais.
 */

const nomes = [
    "Mariana Oliveira", "Ricardo Martins",
    "Fernanda Costa", "Carlos Almeida",
    "Juliana Ferreira", "Paulo Nogueira",
    "Renata Souza", "André Ribeiro",
    "Camila Rodrigues", "Eduardo Lima",
    "Patrícia Moreira", "Marcelo Azevedo",
    "Larissa Barbosa", "Bruno Carvalho",
    "Daniela Teixeira", "Gustavo Almeida",
    "Ana Ribeiro", "Leonardo Mendes",
    "Beatriz Santos", "Felipe Moura",
    "Vanessa Prado", "Thiago Lopes",
    "Débora Cunha", "Rafael Pereira"
];

const especialidades = [
    "Contabilidade",
    "Perícia contábil",
    "Engenharia",
    "Tecnologia",
    "Cálculos judiciais",
    "Perícia digital"
];

const localidades = [
    "São Paulo / SP",
    "Rio de Janeiro / RJ",
    "Campinas / SP",
    "Curitiba / PR",
    "Belo Horizonte / MG",
    "Volta Redonda / RJ"
];

const situacoes = [
    "pendente",
    "em_analise",
    "aprovado",
    "complementacao",
    "indeferido"
];

export const rotulosStatus = {
    pendente: "Pendente",
    em_analise: "Em análise",
    aprovado: "Aprovado",
    complementacao: "Complementação",
    indeferido: "Indeferido"
};

/**
 * Gera registros fixos de demonstração.
 * As datas são anteriores a dezembro de 2026.
 */
export const credenciamentosMock = nomes.map((nome, indice) => {

    const dia = 1 + Math.floor(indice / 2);
    const mes = indice < 12 ? 11 : 10;

    return {
        id: `DEMO-${String(indice + 1).padStart(3, "0")}`,
        nome,
        especialidade:
            especialidades[indice % especialidades.length],
        localidade:
            localidades[indice % localidades.length],
        registro: indice % 3 === 0
            ? "Não informado"
            : `Registro demonstrativo ${indice + 1001}`,
        data: `2026-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`,
        status: situacoes[indice % situacoes.length]
    };
});

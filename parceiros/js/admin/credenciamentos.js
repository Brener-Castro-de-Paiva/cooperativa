/*
 * COJURIS — Credenciamentos reais de profissionais parceiros.
 * Firestore: parceiros_credenciamentos/{id}
 * Leitura paginada e decisões administrativas autenticadas.
 * Pesquisa e ordenação textuais são locais à página exibida.
 * A segurança efetiva deve ser publicada em firestore.rules.
 */
import { iniciarNavegacaoAdmin } from "./componentes/navegacao.js";
import { auth, db, observarAdministrador } from "../core/admin-firebase.js";
import {
    collection, query, where, limit, startAfter, getDocs,
    doc, updateDoc, deleteDoc, serverTimestamp,
    writeBatch
} from "https://www.gstatic.com/firebasejs/12.4.0/firebase-firestore.js";
import { renderizarTabela } from "./componentes/tabela.js";

const colecao = collection(db, "parceiros_credenciamentos");
const TAMANHO_PAGINA = 10;
const STATUS = {
    pendente: "Pendente",
    em_analise: "Em análise",
    aprovado: "Aprovado",
    complementacao: "Complementação",
    indeferido: "Indeferido",
    suspenso: "Suspenso"
};
const estado = {
    usuario: null, pagina: 1, cursores: [null], proxima: false,
    registros: [], selecionado: null, carregando: false, versao: 0
};

const el = id => document.getElementById(id);
const ui = {
    ambiente: document.querySelector(".adm-estrutura"),
    acesso: el("adm-estado-acesso"),
    acessoTexto: el("adm-texto-acesso"),
    mensagem: el("adm-mensagem"),
    atualizar: el("atualizar-credenciamentos"),
    busca: el("busca-credenciamento"),
    status: el("filtro-status"),
    ordenacao: el("ordenacao"),
    limpar: el("limpar-filtros"),
    corpo: el("corpo-credenciamentos"),
    resumo: el("resumo-paginacao"),
    numero: el("pagina-atual"),
    anterior: el("pagina-anterior"),
    proxima: el("proxima-pagina"),
    detalhes: el("detalhes-credenciamento"),
    fechar: el("fechar-detalhes")
};

function informar(texto) {
    ui.mensagem.textContent = texto;
}
function emOperacao(ocupado) {
    estado.carregando = ocupado;
    [ui.atualizar, ui.status, ui.ordenacao, ui.busca, ui.limpar].forEach(
        elemento => elemento.disabled = ocupado
    );
    ui.anterior.disabled = ocupado || estado.pagina <= 1;
    ui.proxima.disabled = ocupado || !estado.proxima;
    ["adm-aprovar", "adm-analisar", "adm-complementar",
     "adm-indeferir", "adm-excluir", "adm-suspender", "adm-reativar"].forEach(id => {
        el(id).disabled = ocupado;
    });
}
function bloquear(motivo) {
    estado.versao++;
    estado.usuario = null;
    estado.selecionado = null;
    estado.registros = [];
    estado.proxima = false;
    ui.ambiente.hidden = true;
    ui.acesso.hidden = false;
    ui.acessoTexto.textContent = motivo;
    ui.detalhes.hidden = true;
}
function iniciarSessao(usuario) {
    estado.usuario = usuario;
    ui.acesso.hidden = true;
    ui.ambiente.hidden = false;
    ui.atualizar.disabled = false;
    reiniciarPaginacao();
    void carregar();
}
function reiniciarPaginacao() {
    estado.pagina = 1;
    estado.cursores = [null];
    estado.proxima = false;
    estado.selecionado = null;
    ui.detalhes.hidden = true;
}

function converterData(dados) {
    if (dados.recebidoEm?.toDate) {
        const data = dados.recebidoEm.toDate();
        const ano = data.getFullYear();
        const mes = String(data.getMonth() + 1).padStart(2, "0");
        const dia = String(data.getDate()).padStart(2, "0");
        return `${ano}-${mes}-${dia}`;
    }
    return typeof dados.data === "string" ? dados.data : "";
}

async function carregar() {
    if (!estado.usuario || estado.carregando) return;
    const atual = ++estado.versao;
    const uidAdmin = estado.usuario.uid;
    emOperacao(true);
    informar("Consultando credenciamentos no Firestore...");
    try {
        const restricoes = [];
        if (ui.status.value !== "todos") {
            restricoes.push(where("status", "==", ui.status.value));
        }
        if (estado.pagina > 1 && estado.cursores[estado.pagina - 1]) {
            restricoes.push(startAfter(estado.cursores[estado.pagina - 1]));
        }
        restricoes.push(limit(TAMANHO_PAGINA + 1));
        const resultado = await getDocs(query(colecao, ...restricoes));
        if (atual !== estado.versao ||
            auth.currentUser?.uid !== uidAdmin || !estado.usuario) return;

        estado.proxima = resultado.docs.length > TAMANHO_PAGINA;
        const docsPagina = resultado.docs.slice(0, TAMANHO_PAGINA);
        estado.registros = docsPagina.map(documento => {
            const dados = documento.data();
            return {
                id: documento.id,
                nome: dados.nome || "Não informado",
                especialidade: dados.especialidade || "Não informada",
                localidade: dados.localidade || "Não informada",
                registro: dados.registro || "Não informado",
                data: converterData(dados),
                status: dados.status || "pendente",
                suspensaoMotivo: dados.suspensaoMotivo || "",
                suspensoEm: dados.suspensoEm || null
            };
        });
        if (estado.proxima && docsPagina.length) {
            estado.cursores[estado.pagina] = docsPagina[docsPagina.length - 1];
        } else {
            estado.cursores.length = estado.pagina;
        }
        estado.selecionado = null;
        ui.detalhes.hidden = true;
        renderizar();
        informar("Consulta concluída. Operações sujeitas às permissões do Firestore.");
    } catch (erro) {
        console.error("Credenciamentos: falha de leitura:", erro.code || erro.message);
        estado.registros = [];
        estado.proxima = false;
        renderizar();
        informar(erro.code === "permission-denied"
            ? "Acesso negado pelo Firestore. Publique as regras específicas para parceiros."
            : erro.code === "failed-precondition"
                ? "Índice exigido pela consulta. Confira o link exibido pelo Firebase no console."
                : "Não foi possível consultar o Firestore. Verifique a conexão e as regras.");
    } finally {
        if (atual === estado.versao) {
            emOperacao(false);
            renderizarNavegacao();
        }
    }
}

function filtrarPagina() {
    const termo = ui.busca.value.trim().toLocaleLowerCase("pt-BR");
    let registros = estado.registros.filter(registro => {
        return [registro.nome, registro.especialidade, registro.localidade]
            .some(valor => String(valor).toLocaleLowerCase("pt-BR").includes(termo));
    });
    if (ui.ordenacao.value === "nome") {
        registros = [...registros].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    } else {
        registros = [...registros].sort((a, b) => {
            const comparacao = String(a.data).localeCompare(String(b.data));
            return ui.ordenacao.value === "antigos" ? comparacao : -comparacao;
        });
    }
    return registros;
}

function renderizarNavegacao() {
    ui.resumo.textContent = `Página ${estado.pagina} · ${estado.registros.length} registro(s) carregado(s) · busca nesta página`;
    ui.numero.textContent = `Página ${estado.pagina}`;
    ui.anterior.disabled = estado.carregando || estado.pagina <= 1;
    ui.proxima.disabled = estado.carregando || !estado.proxima;
}
function renderizar() {
    renderizarTabela({
        corpo: ui.corpo,
        registros: filtrarPagina(),
        rotulosStatus: STATUS,
        aoSelecionar: abrirDetalhes
    });
    renderizarNavegacao();
}
function preencher(id, valor) {
    el(id).textContent = String(valor ?? "—");
}
function abrirDetalhes(registro) {
    estado.selecionado = registro;
    preencher("detalhe-nome", registro.nome);
    preencher("detalhe-area", registro.especialidade);
    preencher("detalhe-localidade", registro.localidade);
    preencher("detalhe-registro", registro.registro);
    preencher("detalhe-data", registro.data ? registro.data.split("-").reverse().join("/") : "—");
    preencher("detalhe-status", STATUS[registro.status] || "Não definido");

    const pendente = ["pendente", "em_analise", "complementacao"].includes(registro.status);
    el("adm-aprovar").hidden = !pendente;
    el("adm-indeferir").hidden = !pendente;
    el("adm-analisar").hidden = registro.status !== "pendente";
    el("adm-complementar").hidden = !["pendente", "em_analise"].includes(registro.status);
    el("adm-suspender").hidden = registro.status !== "aprovado";
    el("adm-reativar").hidden = registro.status !== "suspenso";
    const temSuspensao = Boolean(registro.suspensaoMotivo);
    el("adm-suspensao-info").hidden = !temSuspensao;
    el("adm-suspensao-motivo").textContent = registro.suspensaoMotivo || "—";
    el("adm-suspensao-data").textContent = registro.suspensoEm?.toDate
        ? registro.suspensoEm.toDate().toLocaleString("pt-BR") : "—";
    void carregarHistorico(registro.id);
    ui.detalhes.hidden = false;
    ui.detalhes.scrollIntoView({ behavior: "auto", block: "start" });
    ui.detalhes.focus({ preventScroll: true });
}

async function alterarStatus(status) {
    const registro = estado.selecionado;
    if (!registro || !estado.usuario || estado.carregando) return;
    if (!["pendente", "em_analise", "complementacao"].includes(registro.status)) return;
    if (!window.confirm(`Confirmar alteração de ${registro.nome} para "${STATUS[status]}"?`)) return;
    emOperacao(true);
    try {
        await updateDoc(doc(colecao, registro.id), {
            status,
            atualizadoEm: serverTimestamp(),
            atualizadoPor: estado.usuario.uid
        });
        informar(`Credenciamento atualizado para ${STATUS[status]}.`);
    } catch (erro) {
        console.error("Falha na decisão:", erro.code || erro.message);
        informar("Não foi possível registrar a decisão. Confira as permissões do Firestore.");
    } finally {
        emOperacao(false);
        reiniciarPaginacao();
        await carregar();
    }
}


/**
 * Histórico independente do cadastro. Cada decisão gera um documento
 * imutável na subcoleção e a atualização ocorre no mesmo lote atômico.
 */
async function carregarHistorico(uid) {
    const painel = el("adm-historico");
    const lista = el("adm-historico-lista");
    painel.hidden = false;
    lista.replaceChildren();
    const item = document.createElement("li");
    item.textContent = "Consultando histórico...";
    lista.appendChild(item);
    try {
        const resultado = await getDocs(
            collection(db, "parceiros_credenciamentos", uid, "historico")
        );
        if (estado.selecionado?.id !== uid) return;
        const eventos = resultado.docs.map(d => d.data()).sort((a,b) =>
            (b.ocorridoEm?.toMillis?.() || 0) - (a.ocorridoEm?.toMillis?.() || 0));
        lista.replaceChildren();
        if (!eventos.length) {
            const vazio = document.createElement("li");
            vazio.textContent = "Nenhuma suspensão ou reativação registrada neste histórico.";
            lista.appendChild(vazio);
            return;
        }
        eventos.forEach(e => {
            const li = document.createElement("li");
            const data = e.ocorridoEm?.toDate?.().toLocaleString("pt-BR") || "Data indisponível";
            const titulo = e.statusNovo === "suspenso" ? "Suspensão" : "Reativação";
            li.textContent = `${data} — ${titulo}. ${e.motivo || ""}`;
            lista.appendChild(li);
        });
    } catch (erro) {
        if (estado.selecionado?.id === uid) {
            lista.replaceChildren();
            const falha = document.createElement("li");
            falha.textContent = "Não foi possível consultar o histórico.";
            lista.appendChild(falha);
        }
    }
}

async function mudarSuspensao(reativar) {
    const registro = estado.selecionado;
    const admin = estado.usuario;
    if (!registro || !admin || estado.carregando) return;
    const anterior = reativar ? "suspenso" : "aprovado";
    const novo = reativar ? "aprovado" : "suspenso";
    if (registro.status !== anterior) return;
    const resposta = window.prompt(
        reativar
            ? `Informe a justificativa para reativar o cadastro de ${registro.nome} (mínimo 10 caracteres):`
            : `Informe o motivo da suspensão do cadastro de ${registro.nome} (mínimo 10 caracteres):`
    );
    if (resposta === null) return;
    const motivo = resposta.trim();
    if (motivo.length < 10 || motivo.length > 500) {
        informar("A justificativa deve ter entre 10 e 500 caracteres.");
        return;
    }
    if (!window.confirm(
        `Confirmar ${reativar ? "reativação" : "suspensão"} de ${registro.nome}? A decisão será registrada no histórico.`
    )) return;

    emOperacao(true);
    let sucesso = false;
    try {
        const referencia = doc(colecao, registro.id);
        const evento = doc(collection(referencia, "historico"));
        const lote = writeBatch(db);
        const campos = {
            status: novo,
            atualizadoEm: serverTimestamp(),
            atualizadoPor: admin.uid
        };
        if (reativar) {
            campos.reativadoEm = serverTimestamp();
            campos.reativadoPor = admin.uid;
        } else {
            campos.suspensaoMotivo = motivo;
            campos.suspensoEm = serverTimestamp();
            campos.suspensoPor = admin.uid;
        }
        lote.update(referencia, campos);
        lote.set(evento, {
            statusAnterior: anterior,
            statusNovo: novo,
            motivo,
            administradorUid: admin.uid,
            ocorridoEm: serverTimestamp()
        });
        await lote.commit();
        sucesso = true;
    } catch (erro) {
        console.error("Falha na suspensão ou reativação:", erro.code || erro.message);
        informar("Não foi possível registrar a decisão no Firestore.");
    } finally {
        emOperacao(false);
        if (sucesso) {
            reiniciarPaginacao();
            await carregar();
            informar(reativar
                ? "Credenciamento reativado. Decisão registrada no histórico."
                : "Credenciamento suspenso. Decisão registrada no histórico.");
        }
    }
}

async function excluir() {
    const registro = estado.selecionado;
    if (!registro || !estado.usuario || estado.carregando) return;
    const confirmacao = window.prompt(
        `Excluir definitivamente o credenciamento de ${registro.nome}?\n\n` +
        "Esta operação remove somente o registro no Firestore.\n" +
        "Para confirmar, digite EXCLUIR:"
    );
    if (confirmacao !== "EXCLUIR") return;
    emOperacao(true);
    try {
        await deleteDoc(doc(colecao, registro.id));
        informar("Registro de credenciamento excluído do Firestore.");
    } catch (erro) {
        console.error("Falha na exclusão:", erro.code || erro.message);
        informar("Não foi possível excluir. Verifique as permissões do Firestore.");
    } finally {
        emOperacao(false);
        reiniciarPaginacao();
        await carregar();
    }
}

function iniciar() {
    iniciarNavegacaoAdmin();
    ui.busca.addEventListener("input", renderizar);
    ui.ordenacao.addEventListener("change", renderizar);
    ui.status.addEventListener("change", () => {
        if (estado.carregando) return;
        reiniciarPaginacao();
        void carregar();
    });
    ui.limpar.addEventListener("click", () => {
        ui.busca.value = "";
        ui.ordenacao.value = "recentes";
        ui.status.value = "todos";
        reiniciarPaginacao();
        void carregar();
    });
    ui.atualizar.addEventListener("click", () => {
        reiniciarPaginacao();
        void carregar();
    });
    ui.anterior.addEventListener("click", () => {
        if (estado.carregando || estado.pagina <= 1) return;
        estado.pagina--;
        void carregar();
    });
    ui.proxima.addEventListener("click", () => {
        if (estado.carregando || !estado.proxima) return;
        estado.pagina++;
        void carregar();
    });
    ui.fechar.addEventListener("click", () => {
        ui.detalhes.hidden = true;
        estado.selecionado = null;
    });
    [
        ["adm-aprovar", "aprovado"],
        ["adm-analisar", "em_analise"],
        ["adm-complementar", "complementacao"],
        ["adm-indeferir", "indeferido"]
    ].forEach(([id, status]) =>
        el(id).addEventListener("click", () => void alterarStatus(status))
    );
    el("adm-suspender").addEventListener("click", () => void mudarSuspensao(false));
    el("adm-reativar").addEventListener("click", () => void mudarSuspensao(true));
    el("adm-excluir").addEventListener("click", () => void excluir());

    observarAdministrador({
        autorizado: iniciarSessao,
        bloqueado: bloquear
    });
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", iniciar, { once: true });
} else {
    iniciar();
}

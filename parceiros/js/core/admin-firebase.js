/*
 * COJURIS — Acesso à administração de parceiros.
 * Reaproveita a autenticação do Portal do Cooperado.
 * A permissão efetiva depende também das regras do Firestore.
 */
import { auth, db } from "../../../portal/js/firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.4.0/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/12.4.0/firebase-firestore.js";

export { auth, db };

export function observarAdministrador({ autorizado, bloqueado }) {
    let versao = 0;
    return onAuthStateChanged(auth, async usuario => {
        const atual = ++versao;
        bloqueado(usuario
            ? "Verificando permissões administrativas..."
            : "Entre com sua conta administrativa no Portal do Cooperado.");
        if (!usuario) return;
        try {
            const registro = await getDoc(doc(db, "administradores", usuario.uid));
            if (atual !== versao) return;
            if (!registro.exists() || registro.data().ativo !== true) {
                bloqueado("Esta conta não possui autorização administrativa.");
                return;
            }
            autorizado(usuario);
        } catch (erro) {
            if (atual === versao) {
                console.error("Falha ao verificar administrador:", erro.code || erro.message);
                bloqueado("Não foi possível confirmar sua autorização. Confira a conexão.");
            }
        }
    }, erro => {
        console.error("Falha de autenticação:", erro);
        bloqueado("Não foi possível verificar a sessão.");
    });
}

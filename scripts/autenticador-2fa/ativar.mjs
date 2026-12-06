/* ============================================================
   COJURIS — HABILITAR GOOGLE AUTHENTICATOR (TOTP) NO FIREBASE

   Executar UMA vez, no seu computador (nunca no site).

   Pré-requisitos:
   1. Projeto atualizado para "Firebase Authentication with
      Identity Platform" (Console → Authentication → Settings).
   2. Chave de conta de serviço baixada em:
      Console → Configurações do projeto → Contas de serviço
      → Gerar nova chave privada.
   3. Variável apontando para a chave (não versionar!):
      export GOOGLE_APPLICATION_CREDENTIALS=/caminho/chave.json

   Uso:
      npm install
      npm run ativar     # habilita o TOTP
      npm run status     # apenas mostra a configuração atual
   ============================================================ */

import { initializeApp, applicationDefault } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const PROJETO = process.env.FIREBASE_PROJECT_ID || "cojuris";

// Janelas de 30 s aceitas antes/depois (tolerância de relógio).
// 0 a 10; padrão do Firebase = 5. Usamos 2 (±60 s): tolerante a pequenos atrasos e mais rígido que o padrão.
const JANELAS_ADJACENTES = 2;

initializeApp({ credential: applicationDefault(), projectId: PROJETO });

const gerenciador = getAuth().projectConfigManager();

if (process.argv.includes("--status")) {
    const config = await gerenciador.getProjectConfig();
    console.log(JSON.stringify(config.toJSON(), null, 2));
    process.exit(0);
}

await gerenciador.updateProjectConfig({
    multiFactorConfig: {
        providerConfigs: [
            {
                state: "ENABLED",
                totpProviderConfig: {
                    adjacentIntervals: JANELAS_ADJACENTES
                }
            }
        ]
    }
});

const config = await gerenciador.getProjectConfig();

console.log(`✔ TOTP habilitado no projeto "${PROJETO}".`);
console.log(JSON.stringify(config.toJSON().multiFactorConfig, null, 2));

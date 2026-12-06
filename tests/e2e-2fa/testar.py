"""
COJURIS — Teste de interface da verificação em duas etapas (Firebase simulado).

Não acessa a rede nem o Firebase real: os módulos do Firebase são
substituídos por mocks/. Cobre: ativação, desativação, login do Portal
do Cooperado e login do Portal Individual dos Parceiros.

    pip install playwright && python -m playwright install chromium
    python tests/e2e-2fa/testar.py
"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

RAIZ = Path(__file__).resolve().parents[2]
MOCKS = Path(__file__).resolve().parent / "mocks"
SUBSTITUTOS = {
    "firebase-auth.js": MOCKS / "mock_auth.js",
    "firebase-app.js": MOCKS / "mock_app.js",
    "firebase-firestore.js": MOCKS / "mock_fs.js",
}
TIPOS = {".html": "text/html", ".js": "application/javascript", ".css": "text/css"}
QR_LOCAL = Path(sys.argv[1]) if len(sys.argv) > 1 else None  # qrcode.js opcional (sem rede)


def rota(route):
    url = route.request.url
    for nome, arquivo in SUBSTITUTOS.items():
        if "gstatic.com" in url and url.endswith(nome):
            return route.fulfill(body=arquivo.read_text(), content_type="application/javascript",
                                 headers={"Access-Control-Allow-Origin": "*"})
    if "qrcode-generator" in url and QR_LOCAL:
        return route.fulfill(body=QR_LOCAL.read_bytes(), content_type="application/javascript",
                             headers={"Access-Control-Allow-Origin": "*"})
    if url.startswith("http://cojuris.test/"):
        caminho = RAIZ / url.split("http://cojuris.test/")[1].split("?")[0]
        if caminho.is_file():
            return route.fulfill(body=caminho.read_bytes(),
                                 content_type=TIPOS.get(caminho.suffix, "application/octet-stream"))
        return route.fulfill(status=404, body="")
    return route.abort()


def main():
    with sync_playwright() as pw:
        navegador = pw.chromium.launch()
        pg = navegador.new_page(viewport={"width": 390, "height": 844})
        falhas = []
        pg.on("pageerror", lambda e: falhas.append(str(e)))
        pg.route("**/*", rota)

        # 1 — Ativar
        pg.goto("http://cojuris.test/portal/seguranca.html")
        pg.wait_for_selector("#cartao-2fa:not([hidden])")
        assert pg.inner_text("#status-2fa").strip() == "Desativada"
        pg.click("#btn-ativar-2fa")
        pg.fill("#confirmar-senha", "errada")
        pg.click("#form-confirmar-senha button[type=submit]")
        pg.wait_for_selector("#mensagem-2fa.erro")
        pg.fill("#confirmar-senha", "senha123")
        pg.click("#form-confirmar-senha button[type=submit]")
        pg.wait_for_selector("#form-cadastrar-totp:not([hidden])")
        assert pg.get_attribute("#link-app-totp", "href").startswith("otpauth://totp/COJURIS:")
        pg.fill("#codigo-cadastro", "000000")
        pg.click("#form-cadastrar-totp button[type=submit]")
        pg.wait_for_selector("#mensagem-2fa.erro")
        pg.fill("#codigo-cadastro", "123456")
        pg.click("#form-cadastrar-totp button[type=submit]")
        pg.wait_for_selector("#mensagem-2fa.sucesso")
        assert pg.inner_text("#status-2fa").strip() == "Ativada"
        print("✔ ativação")

        # 2 — Desativar (senha + código)
        pg.click("#btn-desativar-2fa")
        pg.fill("#desativar-senha", "senha123")
        pg.fill("#desativar-codigo", "654321")
        pg.click("#form-desativar button[type=submit]")
        pg.wait_for_selector("#mensagem-2fa.sucesso")
        assert pg.inner_text("#status-2fa").strip() == "Desativada"
        print("✔ desativação")

        # 3 — Login do Portal do Cooperado
        pg.goto("http://cojuris.test/portal/index.html")
        pg.click("#cadastro-box .toggle-link")
        pg.fill("#login-email", "teste@gmail.com")
        pg.fill("#login-senha", "x")
        pg.click("#form-login button[type=submit]")
        pg.wait_for_selector("#mfa-box:not(.hidden)")
        pg.fill("#mfa-codigo", "000000")
        pg.click("#form-mfa button[type=submit]")
        pg.wait_for_selector("#mensagem-mfa.erro")
        pg.click("#mfa-cancelar")
        assert "hidden" not in pg.get_attribute("#login-box", "class")
        assert "hidden" in pg.get_attribute("#cadastro-box", "class")
        pg.click("#form-login button[type=submit]")
        pg.wait_for_selector("#mfa-box:not(.hidden)")
        pg.fill("#mfa-codigo", "654321")
        with pg.expect_request(lambda r: "painel.html" in r.url):
            pg.click("#form-mfa button[type=submit]")
        print("✔ login Portal do Cooperado")

        # 4 — Login do Portal Individual dos Parceiros
        pg.goto("http://cojuris.test/parceiros/individual/acesso.html?sem-sessao")
        pg.wait_for_selector("#form-login-parceiro:not([hidden])")
        pg.fill("#login-email-parceiro", "teste@gmail.com")
        pg.fill("#login-senha-parceiro", "x")
        pg.click("#botao-entrar-parceiro")
        pg.wait_for_selector("dialog[open] #cojuris-totp-codigo")
        pg.click("dialog[open] button[type=button]")  # cancelar
        pg.wait_for_selector("#acesso-mensagem.erro")
        assert "cancelado" in pg.inner_text("#acesso-mensagem")
        pg.click("#botao-entrar-parceiro")
        pg.wait_for_selector("dialog[open] #cojuris-totp-codigo")
        pg.fill("#cojuris-totp-codigo", "111111")
        pg.click("dialog[open] button[type=submit]")
        pg.wait_for_function("document.querySelector('dialog[open] [role=alert]').textContent.length > 0")
        pg.fill("#cojuris-totp-codigo", "654321")
        with pg.expect_request(lambda r: "individual/painel.html" in r.url):
            pg.click("dialog[open] button[type=submit]")
        print("✔ login Portal dos Parceiros")

        # 5 — Credenciamento de parceiros (entrar com conta existente)
        pg.goto("http://cojuris.test/parceiros/cadastro.html?sem-sessao")
        pg.wait_for_selector("#secao-acesso:not([hidden])")
        pg.fill("#acesso-email", "teste@gmail.com")
        pg.fill("#acesso-senha", "senha123")
        pg.click("#form-acesso button[type=submit]")
        pg.wait_for_selector("dialog[open] #cojuris-totp-codigo")
        pg.fill("#cojuris-totp-codigo", "654321")
        pg.click("dialog[open] button[type=submit]")
        pg.wait_for_function("document.getElementById('cadastro-mensagem').textContent.length > 0 && !document.querySelector('dialog[open]')")
        print("✔ credenciamento de parceiros:", pg.inner_text("#cadastro-mensagem"))

        navegador.close()
        if falhas:
            print("Erros de página:", falhas)
            sys.exit(1)
        print("Todos os testes passaram.")


if __name__ == "__main__":
    main()

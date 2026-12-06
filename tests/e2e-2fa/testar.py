"""
COJURIS — Teste de interface da verificação em duas etapas (Firebase simulado).

Não acessa a rede nem o Firebase real: os módulos do Firebase são substituídos
por mocks/ e a biblioteca do QR code é servida localmente (o hash SRI do código
é exigido pelo navegador). Cobre:

  A. contas SEM 2FA nos três logins (Cooperado, Parceiros, credenciamento) + senha errada
  B. contas COM 2FA nos três logins
  C. ativação, QR/SRI e alternativa manual
  D. desativação com sessão mantida e com sessão encerrada pelo Firebase

Uso:
    pip install playwright && python -m playwright install chromium
    npm pack qrcode-generator@1.4.4 && tar xzf qrcode-generator-1.4.4.tgz
    python tests/e2e-2fa/testar.py package/qrcode.js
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
BASE = "http://cojuris.test/"
CORS = {"Access-Control-Allow-Origin": "*"}

if len(sys.argv) < 2:
    sys.exit("Informe o caminho do qrcode.js do pacote qrcode-generator@1.4.4 (ver docstring).")
QR_ORIGINAL = Path(sys.argv[1]).read_bytes()

# Comportamento do "CDN" do QR code em cada cenário: original | adulterado | bloqueado
cdn_qr = {"modo": "original"}


def rota(route):
    url = route.request.url
    for nome, arquivo in SUBSTITUTOS.items():
        if "gstatic.com" in url and url.endswith(nome):
            return route.fulfill(body=arquivo.read_text(), content_type="application/javascript", headers=CORS)
    if url == "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js":
        if cdn_qr["modo"] == "bloqueado":
            return route.abort()
        corpo = QR_ORIGINAL if cdn_qr["modo"] == "original" else QR_ORIGINAL + b"\n/* adulterado */"
        return route.fulfill(body=corpo, content_type="application/javascript", headers=CORS)
    if url.startswith(BASE):
        caminho = RAIZ / url[len(BASE):].split("?")[0]
        if caminho.is_file():
            return route.fulfill(body=caminho.read_bytes(),
                                 content_type=TIPOS.get(caminho.suffix, "application/octet-stream"))
        return route.fulfill(status=404, body="")
    return route.abort()


def nova_pagina(navegador, falhas):
    pg = navegador.new_page(viewport={"width": 390, "height": 844})
    pg.on("pageerror", lambda e: falhas.append(str(e)))
    pg.route("**/*", rota)
    return pg


def sem_dialogo(pg):
    assert pg.locator("dialog[open]").count() == 0, "janela de código não deveria abrir"


# ------------------------------------------------------------------ A
def contas_sem_2fa(pg):
    # A1 — Cooperado: senha errada mantém a mensagem antiga
    pg.goto(BASE + "portal/index.html?sem-sessao&sem-mfa")
    pg.click("#cadastro-box .toggle-link")
    pg.fill("#login-email", "teste@gmail.com")
    pg.fill("#login-senha", "errada")
    pg.click("#form-login button[type=submit]")
    pg.wait_for_selector("#mensagem-login.erro")
    assert pg.inner_text("#mensagem-login") == "E-mail ou senha incorretos."
    assert "hidden" in pg.get_attribute("#mfa-box", "class")
    # A2 — Cooperado: senha certa entra direto, sem etapa de código
    pg.fill("#login-senha", "senha123")
    # Chegar ao painel direto prova que a etapa do código não foi exigida
    with pg.expect_request(lambda r: r.url.endswith("portal/painel.html")):
        pg.click("#form-login button[type=submit]")
    print("✔ A1/A2 Cooperado sem 2FA (senha errada e login direto)")

    # A3 — Parceiros
    pg.goto(BASE + "parceiros/individual/acesso.html?sem-sessao&sem-mfa")
    pg.wait_for_selector("#form-login-parceiro:not([hidden])")
    pg.fill("#login-email-parceiro", "teste@gmail.com")
    pg.fill("#login-senha-parceiro", "errada")
    pg.click("#botao-entrar-parceiro")
    pg.wait_for_selector("#acesso-mensagem.erro")
    assert pg.inner_text("#acesso-mensagem") == "E-mail ou senha incorretos."
    sem_dialogo(pg)
    pg.fill("#login-senha-parceiro", "senha123")
    with pg.expect_request(lambda r: "individual/painel.html" in r.url):
        pg.click("#botao-entrar-parceiro")
    sem_dialogo(pg)
    print("✔ A3 Parceiros sem 2FA (senha errada e login direto)")

    # A4 — Credenciamento
    pg.goto(BASE + "parceiros/cadastro.html?sem-sessao&sem-mfa")
    pg.wait_for_selector("#secao-acesso:not([hidden])")
    pg.fill("#acesso-email", "teste@gmail.com")
    pg.fill("#acesso-senha", "errada")
    pg.click("#btn-entrar")
    pg.wait_for_selector("#cadastro-mensagem.erro")
    assert pg.inner_text("#cadastro-mensagem") == "E-mail ou senha incorretos."
    sem_dialogo(pg)
    pg.fill("#acesso-senha", "senha123")
    pg.click("#btn-entrar")
    pg.wait_for_function("!document.getElementById('cadastro-mensagem').classList.contains('erro') "
                         "&& document.getElementById('secao-acesso').hidden")
    sem_dialogo(pg)
    assert pg.evaluate("window.__mock.log").count("resolved") == 0
    print("✔ A4 Credenciamento sem 2FA (senha errada e login direto)")


# ------------------------------------------------------------------ B
def contas_com_2fa(pg):
    pg.goto(BASE + "portal/index.html?sem-sessao")
    pg.click("#cadastro-box .toggle-link")
    pg.fill("#login-email", "teste@gmail.com")
    pg.fill("#login-senha", "senha123")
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
    with pg.expect_request(lambda r: r.url.endswith("portal/painel.html")):
        pg.click("#form-mfa button[type=submit]")
    print("✔ B1 Cooperado com 2FA")

    pg.goto(BASE + "parceiros/individual/acesso.html?sem-sessao")
    pg.wait_for_selector("#form-login-parceiro:not([hidden])")
    pg.fill("#login-email-parceiro", "teste@gmail.com")
    pg.fill("#login-senha-parceiro", "senha123")
    pg.click("#botao-entrar-parceiro")
    pg.wait_for_selector("dialog[open] #cojuris-totp-codigo")
    pg.click("dialog[open] button[type=button]")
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
    print("✔ B2 Parceiros com 2FA")

    pg.goto(BASE + "parceiros/cadastro.html?sem-sessao")
    pg.wait_for_selector("#secao-acesso:not([hidden])")
    pg.fill("#acesso-email", "teste@gmail.com")
    pg.fill("#acesso-senha", "senha123")
    pg.click("#btn-entrar")
    pg.wait_for_selector("dialog[open] #cojuris-totp-codigo")
    pg.fill("#cojuris-totp-codigo", "654321")
    pg.click("dialog[open] button[type=submit]")
    pg.wait_for_function("document.getElementById('secao-acesso').hidden && !document.querySelector('dialog[open]')")
    print("✔ B3 Credenciamento com 2FA")


# ------------------------------------------------------------------ C
def abrir_ativacao(pg):
    pg.goto(BASE + "portal/seguranca.html")
    pg.wait_for_selector("#cartao-2fa:not([hidden])")
    pg.click("#btn-ativar-2fa")
    pg.fill("#confirmar-senha", "senha123")
    pg.click("#form-confirmar-senha button[type=submit]")
    pg.wait_for_selector("#form-cadastrar-totp:not([hidden])")


def ativacao_e_qr(pg):
    cdn_qr["modo"] = "original"
    pg.goto(BASE + "portal/seguranca.html")
    pg.wait_for_selector("#cartao-2fa:not([hidden])")
    pg.click("#btn-ativar-2fa")
    pg.fill("#confirmar-senha", "errada")
    pg.click("#form-confirmar-senha button[type=submit]")
    pg.wait_for_selector("#mensagem-2fa.erro")
    pg.fill("#confirmar-senha", "senha123")
    pg.click("#form-confirmar-senha button[type=submit]")
    pg.wait_for_selector("#qr-totp:not([hidden])", timeout=5000)
    assert pg.get_attribute("#qr-totp", "src").startswith("data:image/gif;base64,")
    assert pg.is_hidden("#qr-indisponivel")
    assert pg.get_attribute("#link-app-totp", "href").startswith("otpauth://totp/COJURIS:")
    assert pg.text_content("#chave-totp").replace(" ", "") == "JBSWY3DPEHPK3PXPJBSWY3DP"
    pg.fill("#codigo-cadastro", "000000")
    pg.click("#form-cadastrar-totp button[type=submit]")
    pg.wait_for_selector("#mensagem-2fa.erro")
    pg.fill("#codigo-cadastro", "123456")
    pg.click("#form-cadastrar-totp button[type=submit]")
    pg.wait_for_selector("#mensagem-2fa.sucesso")
    assert pg.inner_text("#status-2fa").strip() == "Ativada"
    print("✔ C1 ativação com QR (SRI aceito)")

    for modo, rotulo in (("adulterado", "C2 SRI divergente"), ("bloqueado", "C3 CDN bloqueado")):
        cdn_qr["modo"] = modo
        abrir_ativacao(pg)
        pg.wait_for_selector("#qr-indisponivel:not([hidden])", timeout=12000)
        assert pg.is_hidden("#qr-totp")
        assert pg.evaluate("typeof window.qrcode") == "undefined", "script com SRI inválido não pode executar"
        assert pg.evaluate("document.querySelector('.seguranca-chave').open"), "chave manual deve abrir sozinha"
        assert pg.is_visible("#chave-totp")
        assert pg.get_attribute("#link-app-totp", "href").startswith("otpauth://")
        pg.fill("#codigo-cadastro", "123456")
        pg.click("#form-cadastrar-totp button[type=submit]")
        pg.wait_for_selector("#mensagem-2fa.sucesso")
        print(f"✔ {rotulo}: QR oculto, configuração manual disponível e ativação concluída")
    cdn_qr["modo"] = "original"


# ------------------------------------------------------------------ D
def desativacao(pg):
    # D1 — sessão mantida após unenroll()
    pg.goto(BASE + "portal/seguranca.html?com-2fa")
    pg.wait_for_selector("#etapa-ativa:not([hidden])")
    pg.click("#btn-desativar-2fa")
    pg.fill("#desativar-senha", "senha123")
    pg.fill("#desativar-codigo", "000000")
    pg.click("#form-desativar button[type=submit]")
    pg.wait_for_selector("#mensagem-2fa.erro")
    assert pg.inner_text("#status-2fa").strip() == "Ativada"
    pg.fill("#desativar-codigo", "654321")
    pg.click("#form-desativar button[type=submit]")
    pg.wait_for_selector("#mensagem-2fa.sucesso")
    assert pg.inner_text("#status-2fa").strip() == "Desativada"
    assert pg.url.endswith("seguranca.html?com-2fa")
    print("✔ D1 desativação com sessão mantida")

    # D2 — Firebase invalida a sessão (auth/user-token-expired)
    pg.goto(BASE + "portal/seguranca.html?com-2fa&unenroll-expira")
    pg.wait_for_selector("#etapa-ativa:not([hidden])")
    pg.click("#btn-desativar-2fa")
    pg.fill("#desativar-senha", "senha123")
    pg.fill("#desativar-codigo", "654321")
    pg.click("#form-desativar button[type=submit]")
    pg.wait_for_selector("#mensagem-2fa.sucesso")
    assert "Entre novamente" in pg.inner_text("#mensagem-2fa")
    pg.wait_for_url("**/portal/index.html*", timeout=5000)
    pg.wait_for_selector("#login-box:not(.hidden) #mensagem-login.sucesso")
    assert "desativada" in pg.inner_text("#mensagem-login")
    assert "aviso=" not in pg.url, "parâmetro do aviso deve sair da URL"
    print("✔ D2 sessão encerrada após unenroll(): aviso e novo login exigido")


def main():
    falhas = []
    with sync_playwright() as pw:
        navegador = pw.chromium.launch()
        for etapa in (contas_sem_2fa, contas_com_2fa, ativacao_e_qr, desativacao):
            pg = nova_pagina(navegador, falhas)
            etapa(pg)
            pg.close()
        navegador.close()
    if falhas:
        print("Erros de página:", falhas)
        sys.exit(1)
    print("Todos os testes passaram.")


if __name__ == "__main__":
    main()

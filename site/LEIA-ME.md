# Landing page do SIFAU (passo 16 do plano)

Página estática, **sem build e sem dependência externa**: `index.html` + `estilo.css`
+ `assets/`. Abre por duplo clique e pode ser publicada em qualquer host estático.

## Como publicar

**Opção A — projeto Vercel separado (recomendada, e a que o plano previa).**

1. Vercel → *Add New Project* → importe `dg-senac/sifau`.
2. Em **Root Directory**, escolha `site`. Framework: *Other*. Build: vazio. Output: `.`.
3. Domínio sugerido: `sifau-site.vercel.app` (o app continua em `sifau.vercel.app`).

Separar do app evita que uma alteração de landing derrube o aplicativo: são dois
projetos Vercel apontando para o mesmo repositório, cada um com a sua raiz.

**Opção B — GitHub Pages**, publicando a pasta `site/` (branch `gh-pages`).

## O que conferir depois de publicar

- [ ] O botão **Baixar o aplicativo (APK)** leva a
      `github.com/dg-senac/sifau/releases/latest` (o workflow *Gerar APK* publica ali).
- [ ] **Testar no navegador (PWA)** leva a `https://sifau.vercel.app/`.
- [ ] O rodapé e o FAQ levam a `https://sifau.vercel.app/#/privacidade` — a página de
      privacidade é pública de propósito (LGPD e exigência da Play Store).
- [ ] Trocar `assets/tela-inicio.png` por uma **captura real** da Central de
      fiscalização (o arquivo atual é o ícone, como marcador de posição).
- [ ] Passar o link pelo validador de acessibilidade e conferir com teclado
      (Tab, Enter, Esc) — a página não depende de mouse.

## O que ainda depende de você (não é código)

- **Chave de assinatura do APK** nos segredos do repositório
  (`ANDROID_KEYSTORE_BASE64` e as senhas). Sem ela o APK sai assinado com a chave de
  depuração — serve para conferir, não para distribuir: quem instalar o de teste não
  consegue atualizar para o de produção sem desinstalar.
- **Publicação na Play Store** (opcional): exige a política de privacidade em URL
  pública e a ficha da loja. O app em si já está pronto para o APK.

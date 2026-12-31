Pré-visualização isolada do cartão "Links de Acesso" com os dois links novos.
Não liga ao Firebase: `../src/firebase` é substituído por um objeto vazio.

```sh
cp -r security/student-accounts/preview web/preview
cd web && npm ci && npx vite --config preview/vite.config.mjs
# noutro terminal: node preview/shot.cjs  (gera links-desktop.png e links-mobile.png)
rm -rf web/preview
```

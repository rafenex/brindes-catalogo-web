# BrindesCatalogoWeb

Frontend público multiempresa de catálogo e solicitação de orçamento (Angular 20).

## Desenvolvimento local

```bash
npm start
```

Sobe o servidor de desenvolvimento em `http://localhost:4201/` com proxy de `/api` para `http://localhost:8080` (`proxy.conf.json`).

## Build de produção

```bash
npm run build
```

O Angular (`@angular/build:application`) gera os artefatos estáticos de produção no diretório:

```text
dist/brindes-catalogo-web/browser
```

> **Publicação:** este é o diretório exato que deve ser sincronizado com o bucket S3 do catálogo (não o diretório pai `dist/brindes-catalogo-web`).

## Publicação na AWS (S3 + CloudFront único)

- **Bucket dedicado**: utilize um bucket S3 exclusivo para o frontend (ex.: `brindes-catalogo-web-exemplo`), separado do bucket privado de uploads da API (`brindes-uploads-exemplo`), com *Block Public Access* ativado e leitura via **CloudFront + OAC** (apenas **uma** distribuição CloudFront para o catálogo; o bucket de uploads é acessado apenas pela API via IAM).
- **Encaminhamento da API e multiempresa**: configure na mesma distribuição CloudFront um behavior `/api/*` apontando para a origem da API com `CachingDisabled` e `AllViewerExceptHostHeader`. Mesmo sem encaminhar o `Host` original, a API identifica cada loja pelo cabeçalho `X-Catalog-Domain` (chamadas XHR) e pela query string `?domain=` (imagens/Canvas), preservando o isolamento multiempresa.
- **Links diretos SPA (ex.: `/produto/2036`)**: associe uma **CloudFront Function (Viewer Request)** ao behavior padrão (`Default (*)`) do bucket S3 para reescrever caminhos sem extensão de arquivo para `/index.html`, evitando sobrescrever respostas `403`/`404` reais do behavior `/api/*`:

```javascript
function handler(event) {
  var request = event.request;
  if (request.uri.includes('.')) {
    return request;
  }
  request.uri = '/index.html';
  return request;
}
```

### Comandos manuais de publicação (valores fictícios)

```bash
npm run build

aws s3 sync dist/brindes-catalogo-web/browser s3://brindes-catalogo-web-exemplo \
  --delete \
  --exclude "index.html" \
  --cache-control "public, max-age=31536000, immutable"

aws s3 cp dist/brindes-catalogo-web/browser/index.html s3://brindes-catalogo-web-exemplo/index.html \
  --cache-control "no-cache, no-store, must-revalidate" \
  --content-type "text/html; charset=utf-8"

aws cloudfront create-invalidation \
  --distribution-id EXEMPLOCATALOGO01 \
  --paths "/index.html" "/"
```

Para o passo a passo completo (bucket de uploads, IAM de privilégio mínimo, OAC, CloudFront e variáveis `.env` da API), consulte `brindes-manager-api/docs/migracao-s3-cloudfront.md`.

## Testes unitários

```bash
npm test
```

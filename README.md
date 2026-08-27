# File Vault Manager

O **File Vault Manager** é uma aplicação de gerenciamento de arquivos com backend em FastAPI e dashboard em React/Tailwind. Os arquivos enviados são gravados localmente no diretório `uploads/`; o frontend permite enviar, buscar, ordenar, baixar, copiar links diretos e excluir arquivos.

## Estrutura do projeto

```text
file-vault-manager/
├── backend/
│   └── main.py              # API FastAPI, CORS e servidor do build do frontend
├── client/
│   └── src/                 # Interface React + Tailwind
├── uploads/                 # Arquivos persistidos pelo backend
├── requirements.txt         # Dependências Python
├── package.json             # Dependências e scripts do frontend
└── README.md
```

## Requisitos

| Componente | Versão recomendada | Finalidade |
| --- | --- | --- |
| Python | 3.10 ou superior | Execução da API FastAPI |
| Node.js | 20 ou superior | Desenvolvimento e build do frontend |
| pnpm | 10 ou superior | Gerenciamento das dependências da interface |

## Instalação

Crie e ative um ambiente virtual Python na raiz do projeto. Em seguida, instale as dependências da API.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Para executar a interface no modo de desenvolvimento, instale as dependências JavaScript.

```bash
pnpm install
```

## Execução em desenvolvimento

Abra dois terminais na raiz do projeto. No primeiro, inicie a API em `http://localhost:8000`.

```bash
source .venv/bin/activate
uvicorn backend.main:app --reload --host 0.0.0.0 --port 8000
```

No segundo, execute a interface Vite em `http://localhost:3000`.

```bash
pnpm dev
```

O servidor de desenvolvimento do frontend encaminha automaticamente as chamadas `/upload`, `/files` e `/health` para a API FastAPI local. Portanto, o painel pode ser utilizado diretamente pelo endereço apresentado pelo Vite.

## Execução com um único servidor Python

Para servir o dashboard compilado e a API a partir do mesmo processo FastAPI, gere o build do cliente e execute o backend.

```bash
pnpm build
source .venv/bin/activate
uvicorn backend.main:app --host 0.0.0.0 --port 8000
```

Depois, acesse `http://localhost:8000`. O FastAPI responderá tanto pelas rotas da API quanto pela aplicação React compilada em `dist/public`.

## Endpoints da API

| Método | Rota | Descrição |
| --- | --- | --- |
| `GET` | `/health` | Verifica se o serviço está ativo. |
| `POST` | `/upload` | Recebe um arquivo em `multipart/form-data`, no campo `file`. |
| `GET` | `/files` | Lista nome, tamanho, extensão, data de modificação e URL de cada arquivo. |
| `GET` | `/files/{filename}` | Retorna o arquivo como download. |
| `GET` | `/uploads/{filename}` | Expõe o arquivo diretamente para acesso ou compartilhamento por URL. |
| `DELETE` | `/files/{filename}` | Exclui o arquivo indicado. |

Os nomes recebidos passam por validação para evitar caminhos fora de `uploads/`. Arquivos com o mesmo nome recebem sufixos como ` (1)` para evitar sobrescrita. O limite padrão de upload é 100 MB por arquivo.

## Configuração opcional

| Variável | Padrão | Uso |
| --- | --- | --- |
| `MAX_UPLOAD_MB` | `100` | Define o tamanho máximo aceito para cada arquivo. |
| `ALLOWED_ORIGINS` | `*` | Lista de origens separadas por vírgula autorizadas pelo CORS. |
| `VITE_API_BASE_URL` | vazio | Endereço base alternativo da API, útil quando frontend e backend ficam em domínios diferentes. |

Em um ambiente público, defina `ALLOWED_ORIGINS` com os domínios autorizados em vez de manter o curinga. Por exemplo:

```bash
export ALLOWED_ORIGINS="https://arquivos.exemplo.com,https://admin.exemplo.com"
```

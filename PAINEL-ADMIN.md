# Painel do administrador

Página: `https://professorfeliperodrigues.com.br/admin`

O painel salva tudo no **Firebase Realtime Database** do projeto `cursos-online-b4f4a`:

| Nó no banco | O que guarda | Quem lê | Quem escreve |
|---|---|---|---|
| `/aulas` | Vídeo aulas (título, link, ordem, oculta) | Alunos logados | Só o administrador |
| `/site` | Textos e links das páginas públicas | Qualquer visitante | Só o administrador |

## Configuração (uma vez só)

1. **Criar o banco**: Firebase Console > Build > Realtime Database > *Criar banco de dados*.
   Copie o endereço que aparece no topo (ex.: `https://cursos-online-b4f4a-default-rtdb.firebaseio.com`).
   Se for diferente, troque o `databaseURL` em `Assets/js/firebase-config.js`,
   `administrador/Assets/js/firebase-config.js` e a constante `DATABASE_URL` em `Assets/js/site-dados.js`.
2. **Regras**: aba *Regras* do Realtime Database > cole o conteúdo de `database.rules.json` > *Publicar*.
3. **Login por e-mail**: Authentication > Sign-in method > *E-mail/senha* precisa estar ativado (já está, pois os alunos usam).
4. **Administrador**: só o e-mail `contato@feliperodrigues.net` entra no painel. Ao fazer login com ele em
   qualquer página de login do site (`/login`, `/programas`, `/admin`), ele é levado direto para o painel.
   Para trocar o e-mail, mude `ADMIN_EMAIL` nos dois `firebase-config.js` e o e-mail no `database.rules.json`.
5. **Primeiro uso**: na aba *Vídeo aulas*, clique em *Importar aulas atuais da página* para trazer as aulas que já estavam no `mentoria.html`.

Enquanto o banco estiver vazio, o site continua mostrando o conteúdo que já está escrito no HTML.

## Como usar

- **Adicionar aula**: título + link do YouTube (qualquer formato), Google Drive ou Vimeo. Dá para colar várias de uma vez (`Título | link`, uma por linha).
- **Mudar a ordem**: arraste pela alça ⠿ ou use as setas. Salva na hora.
- **Renumerar títulos**: reescreve o "Aula 00, Aula 01..." do começo dos títulos conforme a ordem.
- **Esconder aula** (👁): some da área do aluno sem apagar.
- **Informações do site**: título e subtítulo da página inicial, link de compra, vídeo de apresentação, preço, aviso para os alunos, link do material e redes sociais. Campo vazio = mantém o texto original do HTML.

## Arquivos

- `admin.html`, `Assets/js/admin-painel.js`, `Assets/css/admin-painel.css`: o painel.
- `Assets/js/site-dados.js`: aplica `/site` nas páginas (marcações `data-site-*` no HTML).
- `Assets/js/aulas.js`: carrega `/aulas` no `mentoria.html`.
- `database.rules.json`: regras de segurança do banco.

# Painel do administrador

Página: `https://professorfeliperodrigues.com.br/admin`

O painel salva tudo no **Firebase Realtime Database** do projeto `cursos-online-b4f4a`:

| Nó no banco | O que guarda | Quem lê | Quem escreve |
|---|---|---|---|
| `/aulas` | Vídeo aulas (título, link, ordem, oculta) | Alunos logados | Só o administrador |
| `/site` | Textos e links das páginas públicas | Qualquer visitante | Só o administrador |
| `/alunos/{uid}` | Cadastro do aluno (nome, sobrenome, e-mail, CPF, nascimento, telefone) | O próprio aluno e o administrador | O próprio aluno e o administrador |
| `/progresso/{uid}/{aulaId}` | Data em que o aluno concluiu cada aula | O próprio aluno e o administrador | O próprio aluno |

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

- O painel tem menu lateral (Painel de Controle) com busca "Encontrar opção", Expandir/Recolher e submenus. O sino no topo mostra as perguntas sem resposta e leva até elas; o avatar abre o menu com Sair. Dá para abrir uma seção direto pelo endereço, ex.: /admin#alunos, /admin#certificado.

- **Adicionar aula**: título + link do YouTube (qualquer formato), Google Drive ou Vimeo. Dá para colar várias de uma vez (`Título | link`, uma por linha).
- **Mudar a ordem**: arraste pela alça ⠿ ou use as setas. Salva na hora.
- **Renumerar títulos**: reescreve o "Aula 00, Aula 01..." do começo dos títulos conforme a ordem.
- **Esconder aula** (👁): some da área do aluno sem apagar.
- **Informações do site**: título e subtítulo da página inicial, link de compra, vídeo de apresentação, preço, aviso para os alunos, link do material e redes sociais. Campo vazio = mantém o texto original do HTML.

## Alunos, aulas concluídas e certificado

- **Cadastro**: aba *Alunos* do painel. Cria o login do aluno e salva todos os dados em `/alunos`. Você continua logado.
  A tabela mostra cada aluno, quantas aulas concluiu e quando gerou o certificado.
- **Aula concluída**: na área do aluno (`/mentoria`), o botão *Marcar aula como concluída* salva no banco e abre a próxima aula.
- **Certificado**: quando o aluno conclui todas as aulas visíveis, aparece *Gerar certificado* (`/certificado.html`).
  O certificado usa o nome e o CPF do cadastro (alunos antigos preenchem os dados na hora) e pode ser salvo em PDF.
- **Carga horária** = soma da duração das aulas visíveis, arredondada para horas inteiras (mínimo 1 h).
  A duração dos vídeos do YouTube é preenchida sozinha ao adicionar a aula; use *Buscar durações do YouTube* para as aulas já existentes.
  Vídeos do Drive/Vimeo: digite a duração (ex.: `12:30` ou `1:05:00`).

## Arquivos

- `admin.html`, `Assets/js/admin-painel.js`, `Assets/css/admin-painel.css`: o painel.
- `Assets/js/site-dados.js`: aplica `/site` nas páginas (marcações `data-site-*` no HTML).
- `Assets/js/aulas.js`: carrega `/aulas` no `mentoria.html`.
- `certificado.html`, `Assets/js/certificado.js`, `Assets/css/certificado.css`: certificado.
- `database.rules.json`: regras de segurança do banco.

## Login com "Não sou robô" e e-mails automáticos (Resend)

As chaves secretas ficam só na Vercel (pasta `api/`), nunca no site.

| Rota | O que faz |
|---|---|
| `POST /api/turnstile` | Confere o "Não sou robô" (Cloudflare Turnstile) antes do login |
| `POST /api/email-boas-vindas` | Só o admin: envia ao aluno novo o login, a senha e o link de acesso |
| `POST /api/email-nova-aula` | Só o admin: avisa todos os alunos de `/alunos` que entrou aula nova |

Configuração:

1. **Cloudflare Turnstile**: dash.cloudflare.com > Turnstile > *Add widget*, domínio `professorfeliperodrigues.com.br`
   (e o domínio `.vercel.app`, se usar). Copie a **Site Key** para `TURNSTILE_SITE_KEY` nos dois `firebase-config.js`.
2. **Resend**: resend.com > *Domains* > adicione `feliperodrigues.net` e crie os registros DNS que ele mostrar.
   Depois crie uma chave em *API Keys*.
3. **Vercel** > projeto `mentoria` > Settings > Environment Variables:
   - `RESEND_API_KEY` = chave do Resend
   - `EMAIL_REMETENTE` = `Prof. Felipe Rodrigues <contato@feliperodrigues.net>`
   - `TURNSTILE_SECRET_KEY` = Secret Key do Turnstile
   Depois, *Redeploy*.
4. Se o domínio estiver no GitHub Pages (e não na Vercel), preencha `API_BASE` nos `firebase-config.js` com o endereço da Vercel.

Enquanto `TURNSTILE_SITE_KEY` estiver vazia, o login funciona sem a verificação.

## Link de cadastro, comentários e perguntas

- **Link de cadastro**: aba *Alunos* > *Gerar link de cadastro* (validade de 1, 7, 30 dias ou sem prazo).
  O link abre `/cadastro?convite=CODIGO`, onde o aluno cria o próprio acesso (com "Não sou robô").
  Os dados vão para `/alunos/{uid}` com o código do link. Dá para desativar um link a qualquer momento.
- **Comentários** (`/comentarios/{aulaId}`): cada aula tem seus comentários, visíveis para todos os alunos logados.
  O aluno pode apagar o próprio comentário; o professor apaga qualquer um na aba *Perguntas*.
- **Perguntas** (`/perguntas/{uid}`): só o aluno e o professor veem. Ao enviar, `/api/email-pergunta` manda um aviso
  para `contato@feliperodrigues.net` (ou `EMAIL_PROFESSOR`, se definido na Vercel). A resposta é dada na aba *Perguntas*
  do painel e aparece para o aluno na aula.

## Módulos e certificados

- **Painel > Módulos**: crie um módulo (ex.: "Excel") e marque as aulas que fazem parte dele. Uma aula pode estar em mais de um módulo.
- Quando o aluno conclui todas as aulas de um módulo, o certificado daquele módulo é gerado sozinho. Ao concluir todas as aulas visíveis do curso, sai o certificado da mentoria completa.
- O certificado só é gerado quando o cadastro do aluno tem nome, sobrenome e CPF válido. Se faltar, a área do aluno avisa e leva para **Editar cadastro**.
- Cada certificado tem um código de 12 caracteres e um QR code que abre `/validar?c=CODIGO`. A página de validação é pública e mostra nome, CPF parcial (`***.456.789-**`, por causa da LGPD), o curso ou módulo, a carga horária e as aulas assistidas.
- Banco: `/modulos`, `/certificados/{codigo}` (leitura pública por código, sem listagem) e `/certificadosAluno/{uid}/{curso|idDoModulo}`.

## Assinatura no certificado

- Aba **Certificado** do painel: desenhe a assinatura (mouse ou dedo) ou envie uma imagem; marque "Remover fundo branco" para foto de papel.
- Preencha nome, cargo, "Emitido por" e CNPJ/registro (opcional) e clique em **Salvar assinatura e dados**.
- Fica em `/certificadoConfig` (leitura pública, escrita só do admin) e é lida na hora de abrir o certificado, então vale para todos, inclusive os já emitidos.
- "Ver certificado de exemplo" abre `/certificado?exemplo=1`.

## Área do aluno

- O botão **Sair** virou um ícone de menu (☰) com foto, nome e e-mail do aluno, e os atalhos **Editar cadastro**, **Certificados** e **Sair**.
- **Editar cadastro** (`/perfil`): nome, sobrenome, CPF, nascimento, telefone e foto (reduzida para 256x256 e salva no próprio banco, sem precisar do Firebase Storage). Também envia o link para trocar a senha.
- Ao mudar nome ou CPF, os certificados já emitidos são atualizados.

## Player protegido das aulas

- O vídeo do YouTube fica atrás de uma camada transparente: o aluno não consegue clicar em "Assistir no YouTube", no título, nos vídeos sugeridos nem usar o botão direito em cima do vídeo. Os controles são do site (`Assets/js/player-aula.js` e `Assets/css/player-aula.css`): play/pausa, barra de progresso, volume, velocidade, qualidade e tela cheia. No fim da aula aparece "Assistir de novo" / "Próxima aula".
- Deixe os vídeos como **Não listado** no YouTube (não "Privado", senão não tocam no site). Nenhum site consegue esconder 100% o vídeo: o código dele precisa chegar ao navegador do aluno.
- Legendas: botão **CC** no player (ou tecla C) liga, desliga e escolhe o idioma. Começa desligada e a escolha do aluno fica salva no navegador. Funciona com as legendas que o vídeo tiver no YouTube, inclusive as automáticas.
- Qualidade: desde 2019 o YouTube não deixa o site escolher a qualidade; ele decide sozinho pela internet do aluno e pelo tamanho do player (em tela cheia costuma subir). O menu mostra isso. No Vimeo a escolha funciona nos planos pagos.
- Vimeo usa os mesmos controles. Vídeos do Google Drive abrem com os controles do Drive (só o botão "abrir em nova janela" fica bloqueado); para proteção completa, prefira YouTube não listado ou Vimeo.

## Login com Google e Apple

Os botões "Continuar com Google" e "Continuar com Apple" ficam no login (`/login`) e no cadastro pelo link (`/cadastro?convite=...`).

1. **Firebase > Authentication > Sign-in method**: ative **Google** (basta escolher o e-mail de suporte) e **Apple**.
2. A Apple exige uma conta Apple Developer (paga): crie um *Services ID*, uma *Key* com "Sign in with Apple" e informe no Firebase o Services ID, o Team ID, o Key ID e a chave. Em "Return URLs" da Apple use `https://cursos-online-b4f4a.firebaseapp.com/__/auth/handler`.
3. **Authentication > Settings > Authorized domains**: adicione `professorfeliperodrigues.com.br` (e `www.` se usar).
4. Quem entra pelo Google/Apple no login sem ter matrícula tem a conta apagada na hora e recebe o aviso para usar o link de cadastro.
5. Se um aluno que tinha senha entrar com o Google usando o mesmo e-mail, o Firebase junta as contas (o progresso continua o mesmo). A partir daí ele entra pelo Google.

## Recuperar senha

- `/recuperacao` envia o link com o Firebase Auth (`sendPasswordResetEmail`) e mostra a tela para criar a senha nova (`confirmPasswordReset`).
- Para o link do e-mail abrir a página do site (e não a página padrão do Firebase): **Authentication > Templates > Redefinição de senha > editar > Personalizar URL de ação** = `https://professorfeliperodrigues.com.br/recuperacao`. Ali também dá para mudar o idioma do e-mail para português.

## Turmas (um login para até 40 alunos)

Painel > **Cadastrar turma** (no menu lateral e no botão da tela Início): dê um nome, o número de vagas (até 40), o e-mail e a senha da turma.

- Quem entra em `/login` com o e-mail da turma vai para `/turma`, a tela **"Quem está estudando?"** (escolha de perfil).
- No primeiro acesso o aluno clica em **Novo aluno** e preenche nome completo, CPF, WhatsApp, e-mail, a própria senha e a foto (opcional).
- Depois ele clica no perfil dele, digita a senha dele e faz o curso normalmente: progresso, certificados, perguntas e Vandinho ficam separados por aluno.
- No menu do aluno aparece **Trocar perfil**, e **Sair** volta para a escolha de perfis. **Sair da turma** (no topo da tela de perfis) desconecta a turma do computador.
- Cada perfil é uma conta normal com o e-mail do aluno: ele também pode entrar direto em `/login` e usar "Esqueci minha senha".
- No painel: ver os alunos da turma, remover um aluno (a vaga fica livre; o aluno não perde nada), alterar vagas, desativar ou excluir a turma.
- Banco: `/turmas/{uid da turma}` com `perfis/p01..p40`; o aluno tem `turma` e `perfil` em `/alunos/{uid}`. Publique o `database.rules.json` novo no Firebase.

## Acompanhar alunos

No menu lateral (ou no botão da tela Início), **Acompanhar alunos** mostra:

- **Resumo:** alunos inscritos, progresso médio, quantos concluíram, ativos nos últimos 7 dias,
  perguntas ao professor sem resposta e perguntas feitas ao Vandinho.
- **Tabela de alunos:** progresso (aulas concluídas), última atividade, perguntas ao professor e ao
  Vandinho. Dá para buscar por nome/e-mail e filtrar (não começaram, em andamento, concluíram,
  sem atividade há 15+ dias).
- **Ver detalhes:** aulas concluídas com data, perguntas ao professor (com resposta) e as perguntas
  ao Vandinho com a resposta dele.
- **Perguntas recentes ao Vandinho I.A:** todas as conversas, com busca.

As perguntas ao Vandinho ficam em `/vandinho/{uid}/{id}` (pergunta, resposta, aula, data). Só o
administrador lê; o aluno só consegue criar registros novos na própria pasta (não lê, não altera,
não apaga). **Publique o `database.rules.json` novo no console do Firebase**, senão o registro falha
(o chat continua funcionando normalmente). Conversas anteriores a esta versão não foram salvas.

## Vandinho I.A (chat de dúvidas de informática)

O botão **Vandinho I.A** na página das aulas abre um chat. O aluno precisa estar logado.
A pergunta vai para `/api/vandinho` (função da Vercel), que responde pela API do Groq, no plano
gratuito, com o modelo aberto GPT-OSS 120B (os modelos Llama do Groq são só para clientes Enterprise). Ele não pesquisa na internet, então não mostra fontes.
A chave fica só na Vercel, nunca no site.

Na Vercel > Project > Settings > Environment Variables (depois, faça um Redeploy):

- `GROQ_API_KEY` (obrigatória): crie em https://console.groq.com > API Keys > Create API Key.
  O plano gratuito tem limite de perguntas por minuto e por dia (veja em console.groq.com > Settings > Limits).
- `VANDINHO_MODELO` (opcional): padrão `openai/gpt-oss-120b`. `openai/gpt-oss-20b` é mais rápido, mas
  responde com menos qualidade. Se o modelo escolhido não estiver liberado, o site tenta o 20B sozinho.
- `VANDINHO_LIMITE_HORA` (opcional): perguntas por aluno por hora, padrão 30.

### Voz do Vandinho

- **Microfone:** o aluno toca no 🎤, fala (até 1 minuto) e toca no ⏹. O áudio vai para `/api/vandinho-voz`,
  que transcreve com o Whisper do Groq (`whisper-large-v3-turbo`), usando a mesma `GROQ_API_KEY`.
  Reconhece português, inglês e espanhol sozinho. O navegador pede permissão para usar o microfone.
- **Respostas em áudio:** o próprio navegador lê a resposta em voz alta, no idioma da resposta, escolhendo
  uma voz masculina quando o aparelho tiver (ex.: Antonio no Edge/Windows). Sem voz masculina instalada,
  usa a voz disponível mais grave. O botão 🔊 no topo do chat liga/desliga a leitura automática e cada
  resposta tem o botão "Ouvir".
- O Vandinho responde no mesmo idioma em que o aluno escreveu ou falou.

## Novas atualizações (avisar os alunos por e-mail)

Em **/admin#atualizacoes** (botão "Novas atualizações" no Início e no menu) aparece tudo o que entrou no ar no site. Clique numa atualização para abrir o pop-up: edite o assunto, o título, a mensagem e o botão, veja a prévia, mande um teste para você e depois envie para todos os alunos.

- O envio é feito pelo **Resend**, no máximo **50 e-mails por dia**: os primeiros 50 alunos recebem na hora e os outros ficam agendados no próprio Resend para os dias seguintes, no mesmo horário (100 alunos = 2 dias). Para mudar o limite, crie a variável `EMAILS_POR_DIA` na Vercel. O Resend agenda até 30 dias, então o máximo é 1.500 alunos por envio.
- Os e-mails agendados aparecem no painel do Resend (Emails > Scheduled), onde dá para cancelar.
- A lista do site fica em `Assets/dados/atualizacoes.json`. Novidades suas (que não vieram com uma versão do site) entram pelo botão "+ Registrar atualização" e ficam no Firebase em `/atualizacoes/extras`. O histórico de envios fica em `/atualizacoes/envios`.
- Precisa publicar as regras novas do banco (`database.rules.json`, nó `atualizacoes`).

/*
 * turma-comum.js
 * Turmas: um e-mail e uma senha de turma, compartilhados por até 40 alunos.
 * Cada aluno da turma tem o próprio perfil (uma conta normal do Firebase, com o e-mail e a
 * senha que ele cria no primeiro acesso), então progresso, certificados e perguntas
 * continuam separados por aluno, como em qualquer outra conta.
 *
 * A sessão da turma fica num segundo "app" do Firebase (nome "turma"), separado do login
 * do aluno. Assim o aluno sai do perfil e volta para a tela "Quem está estudando?"
 * sem digitar de novo o e-mail e a senha da turma.
 *
 * Banco: /turmas/{uidDaTurma} = { nome, email, limite (1-40), ativa, criadoEm,
 *          perfis: { p01..p40: { uid, nome, email, foto?, criadoEm } } }
 *        /alunos/{uidDoPerfil}.turma = uidDaTurma, .perfil = "p01"...
 */
(function () {
    'use strict';

    var LIMITE_MAXIMO = 40;
    var app = null;

    function obterApp() {
        if (!app) {
            app = firebase.apps.filter(function (a) { return a.name === 'turma'; })[0] ||
                firebase.initializeApp(firebase.app().options, 'turma');
        }
        return app;
    }

    // "p01", "p02"... até o limite da turma
    function chaveVaga(n) { return 'p' + String(n).padStart(2, '0'); }

    // É uma conta de turma? (a própria turma pode ler /turmas/{uid})
    function ehTurma(db, uid) {
        return db.ref('turmas/' + uid + '/nome').once('value')
            .then(function (s) { return s.exists(); })
            .catch(function () { return false; });
    }

    // Guarda a sessão da turma no app "turma" e tira do login principal
    function entrarComoTurma(email, senha) {
        return obterApp().auth().signInWithEmailAndPassword(email, senha).then(function () {
            return firebase.auth().signOut();
        });
    }

    // Foto reduzida e recortada em quadrado (JPEG em data URL)
    function reduzirFoto(arquivo, lado, qualidade) {
        return new Promise(function (ok, erro) {
            if (!arquivo || !/^image\//.test(arquivo.type)) { erro(new Error('Escolha um arquivo de imagem.')); return; }
            var leitor = new FileReader();
            leitor.onerror = function () { erro(new Error('Não foi possível ler esta imagem.')); };
            leitor.onload = function () {
                var img = new Image();
                img.onerror = function () { erro(new Error('Não foi possível ler esta imagem.')); };
                img.onload = function () { ok(recortar(img, lado, qualidade)); };
                img.src = leitor.result;
            };
            leitor.readAsDataURL(arquivo);
        });
    }

    function recortar(img, lado, qualidade) {
        var menor = Math.min(img.width || img.naturalWidth, img.height || img.naturalHeight);
        var w = img.width || img.naturalWidth, h = img.height || img.naturalHeight;
        var c = document.createElement('canvas');
        c.width = c.height = lado;
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, lado, lado);
        ctx.drawImage(img, (w - menor) / 2, (h - menor) / 2, menor, menor, 0, 0, lado, lado);
        return c.toDataURL('image/jpeg', qualidade || 0.82);
    }

    // Miniatura (para a tela de perfis) a partir de uma foto já em data URL
    function miniatura(dataUrl) {
        return new Promise(function (ok) {
            if (!dataUrl) { ok(''); return; }
            var img = new Image();
            img.onload = function () { ok(recortar(img, 160, 0.78)); };
            img.onerror = function () { ok(''); };
            img.src = dataUrl;
        });
    }

    window.Turma = {
        LIMITE_MAXIMO: LIMITE_MAXIMO,
        app: obterApp,
        chaveVaga: chaveVaga,
        ehTurma: ehTurma,
        entrarComoTurma: entrarComoTurma,
        reduzirFoto: reduzirFoto,
        miniatura: miniatura
    };
})();

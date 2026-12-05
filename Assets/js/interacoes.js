/*
 * interacoes.js
 * Comentários e perguntas da aula aberta na área do aluno.
 *   /comentarios/{aulaId}/{id}  -> todos os alunos veem
 *   /perguntas/{uid}/{id}       -> só o aluno e o professor veem; o professor responde no painel
 * Ao enviar uma pergunta, /api/email-pergunta avisa o professor por e-mail (Resend).
 */
(function () {
    'use strict';

    var secao = document.getElementById('interacoes');
    if (!secao || !window.firebase) { return; }

    var $ = function (id) { return document.getElementById(id); };
    var db = firebase.database();
    var usuario = null, nome = '', aulaAtual = null, refComentarios = null, perguntas = {};

    function dataHora(ms) {
        return ms ? new Date(ms).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'agora';
    }

    function item(cls, autor, quando, texto, extra) {
        var li = document.createElement('li');
        li.className = cls;
        var meta = document.createElement('div');
        meta.className = 'meta';
        var b = document.createElement('strong');
        b.textContent = autor;
        meta.appendChild(b);
        meta.appendChild(document.createTextNode(' · ' + quando));
        var p = document.createElement('p');
        p.textContent = texto;
        li.appendChild(meta);
        li.appendChild(p);
        (extra || []).forEach(function (x) { li.appendChild(x); });
        return li;
    }

    // ---------- Comentários ----------
    function ouvirComentarios() {
        if (refComentarios) { refComentarios.off(); }
        var lista = $('lista-comentarios-aula');
        lista.textContent = '';
        refComentarios = db.ref('comentarios/' + aulaAtual.id).orderByChild('criadoEm').limitToLast(100);
        refComentarios.on('value', function (snap) {
            var itens = [];
            snap.forEach(function (f) { itens.push(Object.assign({ id: f.key }, f.val())); });
            itens.reverse();
            lista.textContent = '';
            if (!itens.length) {
                var vazio = document.createElement('li');
                vazio.className = 'vazio';
                vazio.textContent = 'Nenhum comentário ainda. Seja o primeiro!';
                lista.appendChild(vazio);
            }
            itens.forEach(function (c) {
                var extra = [];
                if (c.uid === usuario.uid) {
                    var apagar = document.createElement('button');
                    apagar.type = 'button';
                    apagar.className = 'link-acao';
                    apagar.textContent = 'Apagar';
                    apagar.addEventListener('click', function () {
                        if (confirm('Apagar seu comentário?')) { db.ref('comentarios/' + aulaAtual.id + '/' + c.id).remove(); }
                    });
                    extra.push(apagar);
                }
                lista.appendChild(item('comentario', c.nome || 'Aluno', dataHora(c.criadoEm), c.texto || '', extra));
            });
        });
    }

    $('form-comentario').addEventListener('submit', function (e) {
        e.preventDefault();
        var campo = $('texto-comentario');
        var texto = campo.value.trim();
        if (!texto || !aulaAtual) { return; }
        var botao = this.querySelector('button');
        botao.disabled = true;
        db.ref('comentarios/' + aulaAtual.id).push({
            uid: usuario.uid, nome: nome, texto: texto, criadoEm: firebase.database.ServerValue.TIMESTAMP
        }).then(function () { campo.value = ''; })
            .catch(function () { alert('Não foi possível publicar o comentário.'); })
            .then(function () { botao.disabled = false; });
    });

    // ---------- Perguntas ----------
    function desenharPerguntas() {
        var lista = $('minhas-perguntas');
        lista.textContent = '';
        if (!aulaAtual) { return; }
        Object.keys(perguntas)
            .map(function (k) { return Object.assign({ id: k }, perguntas[k]); })
            .filter(function (p) { return p.aulaId === aulaAtual.id; })
            .sort(function (a, b) { return (b.criadoEm || 0) - (a.criadoEm || 0); })
            .forEach(function (p) {
                var extra = [];
                var resp = document.createElement('div');
                resp.className = 'resposta' + (p.resposta ? '' : ' aguardando');
                if (p.resposta) {
                    var t = document.createElement('strong');
                    t.textContent = 'Resposta do professor Felipe (' + dataHora(p.respondidaEm) + '):';
                    var r = document.createElement('p');
                    r.textContent = p.resposta;
                    resp.appendChild(t);
                    resp.appendChild(r);
                } else {
                    resp.textContent = 'Aguardando resposta do professor.';
                }
                extra.push(resp);
                lista.appendChild(item('pergunta', 'Sua pergunta', dataHora(p.criadoEm), p.texto || '', extra));
            });
    }

    function avisarProfessor(id) {
        var base = (window.API_BASE || '').replace(/\/$/, '');
        return usuario.getIdToken().then(function (token) {
            return fetch(base + '/api/email-pergunta', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
                body: JSON.stringify({ perguntaId: id })
            });
        }).catch(function () { /* a pergunta já está salva; o professor também vê no painel */ });
    }

    $('form-pergunta').addEventListener('submit', function (e) {
        e.preventDefault();
        var campo = $('texto-pergunta');
        var texto = campo.value.trim();
        if (!texto || !aulaAtual) { return; }
        var botao = this.querySelector('button');
        botao.disabled = true;
        var ref = db.ref('perguntas/' + usuario.uid).push();
        ref.set({
            nome: nome,
            email: usuario.email || '',
            aulaId: aulaAtual.id,
            aulaTitulo: aulaAtual.titulo || '',
            texto: texto,
            criadoEm: firebase.database.ServerValue.TIMESTAMP
        }).then(function () {
            campo.value = '';
            avisarProfessor(ref.key);
            alert('Pergunta enviada! A resposta do professor vai aparecer aqui nesta aula.');
        }).catch(function () { alert('Não foi possível enviar a pergunta.'); })
            .then(function () { botao.disabled = false; });
    });

    // ---------- Início ----------
    function trocarAula(aula) {
        aulaAtual = aula;
        secao.hidden = false;
        $('aula-comentarios-titulo').textContent = aula.titulo || '';
        ouvirComentarios();
        desenharPerguntas();
    }

    var pendente = null;
    document.addEventListener('aula-selecionada', function (e) {
        if (aulaAtual && aulaAtual.id === e.detail.id) { return; }
        if (usuario) { trocarAula(e.detail); } else { pendente = e.detail; }
    });

    firebase.auth().onAuthStateChanged(function (u) {
        if (!u) { return; }
        usuario = u;
        nome = u.displayName || (u.email || '').split('@')[0];
        db.ref('alunos/' + u.uid).once('value').then(function (s) {
            var a = s.val();
            if (a && a.nome) { nome = (a.nome + ' ' + (a.sobrenome || '')).trim(); }
        }).catch(function () {});
        db.ref('perguntas/' + u.uid).on('value', function (s) { perguntas = s.val() || {}; desenharPerguntas(); });
        if (pendente) { trocarAula(pendente); pendente = null; }
    });
})();

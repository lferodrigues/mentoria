/*
 * admin-atualizacoes.js
 * Aba "Novas atualizações" do painel (/admin#atualizacoes): lista tudo o que entrou no ar
 * no site e abre um pop-up para escrever e enviar o e-mail da novidade para todos os alunos.
 *
 * De onde vêm as atualizações:
 *   Assets/dados/atualizacoes.json        -> as do site (atualizadas a cada versão publicada)
 *   /atualizacoes/extras/{id}             -> as que o professor registra no próprio painel
 * Histórico de envios:
 *   /atualizacoes/envios/{id}/{envioId}   = { enviadoEm, total, enviados, agendados, dias, assunto, cronograma, erros }
 *
 * O e-mail sai por /api/email-atualizacao (Resend), no máximo 50 por dia: os primeiros
 * 50 alunos recebem na hora e os outros ficam agendados no Resend para os dias seguintes.
 */
(function () {
    'use strict';

    var $ = function (sel) { return document.querySelector(sel); };
    var P = function () { return window.AdminPainel; };
    var db, auth;

    var doSite = [];       // do arquivo JSON
    var extras = {};       // do Firebase
    var envios = {};       // id -> { envioId: {...} }
    var porDia = 50;
    var totalAlunos = null;
    var atual = null;      // atualização aberta no pop-up
    var iniciado = false;

    // ---------- Utilidades ----------
    function dataCurta(iso) {
        var p = String(iso || '').split('-');
        return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : '';
    }
    function diaSemana(ms) {
        return new Date(ms).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });
    }
    function hojeIso() {
        var d = new Date();
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
    function plural(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }

    // Divide os alunos em dias de envio (50 por dia), para mostrar antes de enviar
    function planejar(total) {
        var dias = [], agora = Date.now();
        for (var i = 0; i * porDia < total; i++) {
            dias.push({ data: agora + i * 86400000, quantidade: Math.min(porDia, total - i * porDia) });
        }
        return dias;
    }
    function textoPlano(total) {
        if (!total) { return 'Nenhum aluno com e-mail cadastrado ainda.'; }
        var dias = planejar(total);
        if (dias.length === 1) { return 'Vai para ' + plural(total, 'aluno', 'alunos') + ', todos hoje.'; }
        return 'Vai para ' + total + ' alunos em ' + dias.length + ' dias (' + porDia + ' por dia): ' +
            dias.map(function (d, i) { return d.quantidade + (i === 0 ? ' hoje' : i === 1 ? ' amanhã' : ' em ' + diaSemana(d.data)); }).join(', ') + '.';
    }

    // ---------- API ----------
    function api(dados) {
        var base = (window.API_BASE || '').replace(/\/$/, '');
        return auth.currentUser.getIdToken().then(function (token) {
            return fetch(base + '/api/email-atualizacao', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
                body: JSON.stringify(dados)
            });
        }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (j) {
                if (!r.ok) { throw new Error(j.erro || ('erro ' + r.status)); }
                return j;
            });
        }, function () { throw new Error('sem conexão com a API de e-mails'); });
    }

    // ---------- Lista ----------
    function todas() {
        var lista = doSite.map(function (a) { return Object.assign({ origem: 'site' }, a); });
        Object.keys(extras).forEach(function (id) {
            lista.push(Object.assign({ origem: 'painel', id: id, publico: true }, extras[id]));
        });
        return lista.sort(function (a, b) {
            return (b.data || '').localeCompare(a.data || '') || ((b.criadoEm || 0) - (a.criadoEm || 0));
        });
    }

    function ultimoEnvio(id) {
        var lista = envios[id] ? Object.keys(envios[id]).map(function (k) { return envios[id][k]; }) : [];
        lista.sort(function (a, b) { return (b.enviadoEm || 0) - (a.enviadoEm || 0); });
        return lista[0] || null;
    }

    function statusEnvio(env) {
        if (!env) { return null; }
        var fim = env.enviadoEm + Math.max(0, (env.dias || 1) - 1) * 86400000;
        if (env.dias > 1 && fim > Date.now()) {
            return 'Enviando: ' + plural(env.total, 'aluno', 'alunos') + ' até ' + diaSemana(fim);
        }
        return 'E-mail enviado em ' + P().dataHora(env.enviadoEm) + ' para ' + plural(env.total, 'aluno', 'alunos');
    }

    function desenhar() {
        var el = P().el, caixa = $('#at-lista');
        caixa.innerHTML = '';
        var lista = todas(), pendentes = 0;
        lista.forEach(function (a) {
            var env = ultimoEnvio(a.id);
            if (!env && a.publico !== false) { pendentes++; }
            var status = statusEnvio(env);
            var item = el('button', { classe: 'at-item' + (env ? ' enviado' : ''), type: 'button', onclick: function () { abrir(a); } }, [
                el('span', { classe: 'at-data', texto: dataCurta(a.data) }),
                el('span', { classe: 'at-textos' }, [
                    el('strong', { texto: a.titulo }),
                    el('span', { classe: 'at-resumo', texto: a.resumo || '' }),
                    el('span', { classe: 'at-etiquetas' }, [
                        el('span', { classe: 'etiqueta' + (env ? '' : ' at-pendente'), texto: status || 'Alunos ainda não avisados' }),
                        a.publico === false ? el('span', { classe: 'etiqueta at-neutra', texto: 'Mudança no painel' }) : null,
                        a.origem === 'painel' ? el('span', { classe: 'etiqueta at-neutra', texto: 'Registrada por você' }) : null
                    ])
                ]),
                el('span', { classe: 'at-acao', texto: env ? 'Enviar de novo' : 'Avisar alunos' })
            ]);
            caixa.appendChild(item);
        });
        $('#at-vazio').hidden = lista.length > 0;
        document.querySelectorAll('[data-contador-atualizacoes]').forEach(function (c) {
            c.textContent = pendentes;
            c.hidden = !pendentes;
            c.title = plural(pendentes, 'atualização sem aviso aos alunos', 'atualizações sem aviso aos alunos');
        });
    }

    // ---------- Pop-up ----------
    var timerPrevia, pedidoPrevia = 0, enviando = false;

    function campos() {
        return {
            assunto: $('#atm-assunto').value.trim(),
            titulo: $('#atm-titulo-email').value.trim(),
            mensagem: $('#atm-mensagem').value.trim(),
            botaoTexto: $('#atm-botao').value.trim(),
            botaoLink: $('#atm-link').value.trim()
        };
    }

    function abrir(a) {
        atual = a;
        $('#atm-selo').textContent = 'Atualização de ' + dataCurta(a.data);
        $('#atm-titulo').textContent = a.titulo;
        // Texto com cara de conversa (assunto curto, sem "promoção"/"novidade"), que ajuda a cair na Caixa de entrada
        $('#atm-assunto').value = a.titulo;
        $('#atm-titulo-email').value = 'Oi, {nome}!';
        $('#atm-mensagem').value = a.resumo || '';
        $('#atm-botao').value = a.botao || 'Ver novidade';
        $('#atm-link').value = a.link || '/mentoria';
        var env = ultimoEnvio(a.id), aviso = $('#atm-ja-enviado');
        aviso.hidden = !env;
        aviso.textContent = env ? 'Atenção: ' + statusEnvio(env).charAt(0).toLowerCase() + statusEnvio(env).slice(1) + '. Se enviar de novo, os alunos recebem outro e-mail.' : '';
        $('#atm-confirmar').hidden = true;
        $('#atm-editor').hidden = false;
        $('#atm-rodape').hidden = false;
        mostrarPlano();
        $('#at-modal').hidden = false;
        document.body.classList.add('com-modal');
        $('#atm-previa').srcdoc = '';
        atualizarPrevia(0);
        setTimeout(function () { $('#atm-assunto').focus(); }, 30);
    }

    function fechar() {
        if (enviando) { return; }
        $('#at-modal').hidden = true;
        document.body.classList.remove('com-modal');
        atual = null;
    }

    function mostrarPlano(resultado) {
        var caixa = $('#atm-cronograma');
        caixa.innerHTML = '';
        var el = P().el;
        if (resultado) {
            caixa.className = 'atm-cronograma resultado' + (resultado.erros && resultado.erros.length ? ' com-erro' : '');
            caixa.appendChild(el('strong', { texto: resultado.erros && resultado.erros.length && !((resultado.enviados || 0) + (resultado.agendados || 0)) ? 'O envio falhou' : 'Pronto!' }));
            var partes = [];
            if (resultado.enviados) { partes.push(plural(resultado.enviados, 'e-mail saiu agora', 'e-mails saíram agora')); }
            if (resultado.agendados) { partes.push(plural(resultado.agendados, 'ficou agendado', 'ficaram agendados') + ' no Resend para os próximos dias'); }
            if (!partes.length && !(resultado.erros || []).length) { partes.push('Nenhum aluno com e-mail para receber.'); }
            caixa.appendChild(el('span', { texto: partes.join(' e ') + '.' }));
            var ul = el('ul', { classe: 'atm-dias' });
            (resultado.cronograma || []).forEach(function (d, i) {
                ul.appendChild(el('li', { classe: d.ok ? '' : 'falhou', texto: (i === 0 ? 'Hoje' : diaSemana(Date.parse(d.data))) + ': ' + plural(d.quantidade, 'e-mail', 'e-mails') + (d.ok ? '' : ' (falhou: ' + (d.erro || 'erro') + ')') }));
            });
            caixa.appendChild(ul);
            return;
        }
        caixa.className = 'atm-cronograma';
        caixa.appendChild(el('span', { texto: totalAlunos === null ? 'Contando os alunos...' : textoPlano(totalAlunos) }));
    }

    function atualizarPrevia(espera) {
        clearTimeout(timerPrevia);
        timerPrevia = setTimeout(function () {
            var c = campos(), meu = ++pedidoPrevia;
            if (!c.assunto || !c.titulo || !c.mensagem) { $('#atm-previa-status').textContent = 'Preencha assunto, título e mensagem para ver a prévia.'; return; }
            $('#atm-previa-status').textContent = 'Atualizando a prévia...';
            api(Object.assign({ previa: true }, c)).then(function (j) {
                if (meu !== pedidoPrevia) { return; }
                $('#atm-previa').srcdoc = j.html;
                $('#atm-previa-assunto').textContent = j.assunto;
                $('#atm-previa-status').textContent = 'Exemplo de como o aluno vê o e-mail (com o nome do primeiro aluno da lista).';
                if (typeof j.total === 'number') { totalAlunos = j.total; }
                if (j.porDia) { porDia = j.porDia; document.querySelectorAll('[data-at-por-dia]').forEach(function (s) { s.textContent = porDia; }); }
                if (!$('#atm-editor').hidden) { mostrarPlano(); }
            }).catch(function (e) {
                if (meu !== pedidoPrevia) { return; }
                $('#atm-previa-status').textContent = 'Não foi possível montar a prévia: ' + e.message;
            });
        }, espera);
    }

    function validar() {
        var c = campos();
        if (!c.assunto || !c.titulo || !c.mensagem || !c.botaoTexto || !c.botaoLink) {
            P().avisar('Preencha todos os campos do e-mail.', true);
            return null;
        }
        if (!/^(\/|https:\/\/)/i.test(c.botaoLink)) {
            P().avisar('O link do botão precisa começar com / (página do site) ou https://.', true);
            return null;
        }
        return c;
    }

    function travar(sim) {
        enviando = sim;
        ['#atm-teste', '#atm-enviar', '#atm-cancelar', '#atm-confirmar-sim', '#atm-voltar', '#atm-fechar'].forEach(function (s) { $(s).disabled = sim; });
    }

    function enviarTeste() {
        var c = validar();
        if (!c) { return; }
        travar(true);
        $('#atm-teste').textContent = 'Enviando teste...';
        api(Object.assign({ teste: true }, c))
            .then(function (j) {
                if (!j.ok) { throw new Error((j.erros || [])[0] || 'falhou'); }
                P().avisar('Teste enviado para ' + (auth.currentUser.email || 'o seu e-mail') + '. Confira a caixa de entrada.');
            })
            .catch(function (e) { P().avisar('O teste falhou: ' + e.message, true); })
            .then(function () { travar(false); $('#atm-teste').textContent = 'Enviar teste para mim'; });
    }

    function pedirConfirmacao() {
        if (!validar()) { return; }
        if (totalAlunos === 0) { P().avisar('Nenhum aluno com e-mail cadastrado para receber.', true); return; }
        $('#atm-confirmar-texto').textContent = (totalAlunos === null ? 'O e-mail vai para todos os alunos cadastrados, ' + porDia + ' por dia.' : textoPlano(totalAlunos)) +
            ' Os e-mails dos próximos dias ficam agendados no Resend e saem no mesmo horário de hoje.';
        $('#atm-confirmar').hidden = false;
        $('#atm-confirmar-sim').focus();
    }

    function enviarTodos() {
        var c = validar();
        if (!c || !atual) { return; }
        var a = atual;
        travar(true);
        $('#atm-confirmar-sim').textContent = 'Enviando...';
        api(c).then(function (j) {
            $('#atm-confirmar').hidden = true;
            $('#atm-editor').hidden = true;
            $('#atm-rodape').hidden = true;
            mostrarPlano(j);
            var algum = (j.enviados || 0) + (j.agendados || 0);
            if (!algum) { return; }
            var registro = {
                enviadoEm: firebase.database.ServerValue.TIMESTAMP,
                total: algum,
                enviados: j.enviados || 0,
                agendados: j.agendados || 0,
                dias: j.dias || 1,
                assunto: c.assunto.slice(0, 150),
                cronograma: (j.cronograma || []).map(function (d) { return { data: String(d.data), quantidade: d.quantidade, ok: !!d.ok }; })
            };
            if (j.erros && j.erros.length) { registro.erros = j.erros.map(function (e) { return String(e).slice(0, 300); }); }
            return db.ref('atualizacoes/envios/' + a.id).push(registro).catch(function (e) {
                P().avisar('Os e-mails foram enviados, mas não consegui salvar o histórico (' + (e.code === 'PERMISSION_DENIED' ? 'publique as regras novas do banco' : e.message) + ').', true);
            });
        }).catch(function (e) {
            $('#atm-confirmar').hidden = true;
            P().avisar('O envio falhou: ' + e.message, true);
        }).then(function () {
            travar(false);
            $('#atm-confirmar-sim').textContent = 'Sim, enviar';
            // Depois do resultado, o único botão é fechar
            if ($('#atm-editor').hidden) { $('#atm-fechar').focus(); }
        });
    }

    // ---------- Registrar atualização pelo painel ----------
    function iniciarFormNova() {
        $('#at-nova').addEventListener('click', function () {
            var f = $('#form-at-nova');
            f.hidden = !f.hidden;
            if (!f.hidden) { $('#atn-titulo').focus(); }
        });
        $('#atn-cancelar').addEventListener('click', function () { $('#form-at-nova').hidden = true; });
        $('#form-at-nova').addEventListener('submit', function (e) {
            e.preventDefault();
            var link = $('#atn-link').value.trim() || '/mentoria';
            if (!/^(\/|https:\/\/)/i.test(link)) { P().avisar('O link precisa começar com / ou https://.', true); return; }
            var dados = {
                titulo: $('#atn-titulo').value.trim(),
                resumo: $('#atn-resumo').value.trim(),
                link: link,
                botao: $('#atn-botao').value.trim() || 'Ver novidade',
                data: hojeIso(),
                criadoEm: firebase.database.ServerValue.TIMESTAMP
            };
            var ref = db.ref('atualizacoes/extras').push();
            ref.set(dados).then(function () {
                e.target.reset();
                e.target.hidden = true;
                P().avisar('Atualização registrada. Clique nela para avisar os alunos.');
            }).catch(P().falhou);
        });
    }

    // ---------- Início ----------
    function iniciar() {
        if (iniciado) { return; }
        iniciado = true;
        db = firebase.database();
        auth = firebase.auth();

        fetch('./Assets/dados/atualizacoes.json?v=' + Date.now(), { cache: 'no-cache' })
            .then(function (r) { return r.json(); })
            .then(function (j) { doSite = j.atualizacoes || []; desenhar(); })
            .catch(function () { P().avisar('Não foi possível carregar a lista de atualizações do site.', true); });

        db.ref('atualizacoes/extras').on('value', function (s) { extras = s.val() || {}; desenhar(); }, function () { /* regras ainda não publicadas */ });
        db.ref('atualizacoes/envios').on('value', function (s) { envios = s.val() || {}; desenhar(); }, function () { /* idem */ });
        // Total de quem recebe (mesma regra da API): alunos + perfis das turmas, sem o e-mail da turma,
        // e-mails repetidos contam uma vez
        var alunosDb = null, turmasDb = {};
        function contar() {
            if (!alunosDb) { return; }
            var turmaEmails = {}, vistos = {}, add = function (e) {
                e = String(e || '').trim().toLowerCase();
                if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) { vistos[e] = true; }
            };
            Object.keys(turmasDb).forEach(function (uid) {
                var t = turmasDb[uid] || {};
                if (t.email) { turmaEmails[String(t.email).trim().toLowerCase()] = true; }
                Object.keys(t.perfis || {}).forEach(function (k) { add((t.perfis[k] || {}).email); });
            });
            Object.keys(alunosDb).forEach(function (uid) { if (!turmasDb[uid]) { add((alunosDb[uid] || {}).email); } });
            Object.keys(turmaEmails).forEach(function (e) { delete vistos[e]; });
            totalAlunos = Object.keys(vistos).length;
            if (atual && !$('#atm-editor').hidden) { mostrarPlano(); }
        }
        db.ref('alunos').on('value', function (s) { alunosDb = s.val() || {}; contar(); }, function () { totalAlunos = null; });
        db.ref('turmas').on('value', function (s) { turmasDb = s.val() || {}; contar(); }, function () {});

        iniciarFormNova();
        ['#atm-assunto', '#atm-titulo-email', '#atm-mensagem', '#atm-botao', '#atm-link'].forEach(function (s) {
            $(s).addEventListener('input', function () { atualizarPrevia(600); });
        });
        $('#atm-fechar').addEventListener('click', fechar);
        $('#atm-cancelar').addEventListener('click', fechar);
        $('#atm-teste').addEventListener('click', enviarTeste);
        $('#atm-enviar').addEventListener('click', pedirConfirmacao);
        $('#atm-voltar').addEventListener('click', function () { $('#atm-confirmar').hidden = true; });
        $('#atm-confirmar-sim').addEventListener('click', enviarTodos);
        $('#at-modal').addEventListener('click', function (e) { if (e.target === this) { fechar(); } });
        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape' || $('#at-modal').hidden) { return; }
            if (!$('#atm-confirmar').hidden && !enviando) { $('#atm-confirmar').hidden = true; } else { fechar(); }
        });
    }

    window.AdminAtualizacoes = { iniciar: iniciar };
})();

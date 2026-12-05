/*
 * cadastro-aluno.js
 * Página pública de cadastro, aberta pelo link gerado no painel (cadastro?convite=CODIGO).
 * Confere o link, o "Não sou robô", cria o login no Firebase e salva os dados em /alunos/{uid}.
 * Também dá para se cadastrar com Google ou Apple: o login vem da conta escolhida e o aluno
 * só completa CPF, telefone e nascimento.
 */
(function () {
    'use strict';

    var $ = function (id) { return document.getElementById(id); };
    var db = firebase.database();
    var codigo = new URLSearchParams(window.location.search).get('convite') || '';
    var form = $('form-cadastro');
    var erro = $('erro-cadastro');
    var botao = $('botao-cadastro');
    var social = null; // { usuario, provedor } quando o cadastro é pelo Google/Apple

    $('ano').textContent = new Date().getFullYear();

    function formatarCpf(v) {
        var n = String(v || '').replace(/\D/g, '').slice(0, 11);
        return n.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
    }
    function cpfValido(v) {
        var n = String(v || '').replace(/\D/g, '');
        if (n.length !== 11 || /^(\d)\1{10}$/.test(n)) { return false; }
        for (var t = 9; t < 11; t++) {
            var soma = 0;
            for (var i = 0; i < t; i++) { soma += Number(n[i]) * (t + 1 - i); }
            if (((soma * 10) % 11) % 10 !== Number(n[t])) { return false; }
        }
        return true;
    }
    function formatarTelefone(v) {
        var n = String(v || '').replace(/\D/g, '').slice(0, 11);
        return n.replace(/^(\d{2})(\d)/, '($1) $2').replace(/(\d{5})(\d{4})$/, '$1-$2');
    }
    function formatarData(v) {
        var n = String(v || '').replace(/\D/g, '').slice(0, 8);
        return n.replace(/^(\d{2})(\d)/, '$1/$2').replace(/^(\d{2})\/(\d{2})(\d)/, '$1/$2/$3');
    }
    // dd/mm/aaaa -> aaaa-mm-dd ("" se vazio, null se inválido)
    function dataIso(v) {
        if (!v) { return ''; }
        var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v);
        if (!m) { return null; }
        var d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
        if (d.getDate() !== Number(m[1]) || d.getMonth() !== Number(m[2]) - 1 || d.getFullYear() < 1900 || d > new Date()) { return null; }
        return m[3] + '-' + m[2] + '-' + m[1];
    }

    $('cpf').addEventListener('input', function () { this.value = formatarCpf(this.value); });
    $('telefone').addEventListener('input', function () { this.value = formatarTelefone(this.value); });
    $('nascimento').addEventListener('input', function () { this.value = formatarData(this.value); });

    function linkInvalido(msg) {
        $('status-convite').textContent = msg;
        $('status-convite').classList.add('erro');
    }

    // 1) Confere o link
    if (!/^[a-z0-9]{10,40}$/.test(codigo)) {
        linkInvalido('Este link de cadastro é inválido. Peça um novo link ao professor.');
        return;
    }
    db.ref('convites/' + codigo).once('value').then(function (snap) {
        var c = snap.val();
        if (!c || !c.ativo) { linkInvalido('Este link de cadastro não existe ou foi desativado. Peça um novo link ao professor.'); return; }
        if (c.expiraEm && c.expiraEm < Date.now()) { linkInvalido('Este link de cadastro venceu. Peça um novo link ao professor.'); return; }
        $('status-convite').hidden = true;
        form.hidden = false;
        window.Verificacao.iniciar('#turnstile');
        if (window.LoginSocial) { window.LoginSocial.montar(aoEntrarSocial, function (msg) { erro.textContent = msg; }, 'Cadastrar com'); }
    }).catch(function () {
        linkInvalido('Não foi possível conferir o link agora. Tente de novo em instantes.');
    });

    var MENSAGENS = {
        'auth/email-already-in-use': 'Este e-mail já tem cadastro. Use "Entrar" ou "Esqueci minha senha".',
        'auth/invalid-email': 'E-mail inválido.',
        'auth/weak-password': 'A senha precisa de pelo menos 6 caracteres.',
        'auth/network-request-failed': 'Sem conexão. Verifique sua internet.',
        'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos.'
    };

    // 2a) Cadastro com Google / Apple: preenche o que der e esconde e-mail e senha
    function aoEntrarSocial(cred, provedor) {
        erro.textContent = '';
        var u = cred.user;
        var novo = cred.additionalUserInfo && cred.additionalUserInfo.isNewUser;
        return db.ref('alunos/' + u.uid).once('value').then(function (snap) {
            if (!novo && snap.exists()) {
                window.location.href = './mentoria'; // já era aluno
                return;
            }
            social = { usuario: u, provedor: provedor };
            var partes = (u.displayName || '').trim().split(/\s+/).filter(Boolean);
            if (partes.length && !$('nome').value) { $('nome').value = partes[0]; }
            if (partes.length > 1 && !$('sobrenome').value) { $('sobrenome').value = partes.slice(1).join(' '); }
            $('email').value = u.email || '';
            $('email').readOnly = true;
            $('bloco-senha').hidden = true;
            document.querySelector('[data-login-social]').hidden = true;
            $('aviso-social').hidden = false;
            $('aviso-social').textContent = 'Conta ' + (provedor === 'apple' ? 'Apple' : 'Google') + ' conectada (' + (u.email || 'sem e-mail') +
                '). Complete os dados abaixo para concluir o cadastro.';
            botao.querySelector('.texto').textContent = 'Concluir cadastro';
            $('cpf').focus();
        });
    }

    function salvarAluno(usuario, nome, sobrenome, email, nascimento) {
        return db.ref('alunos/' + usuario.uid).set({
            nome: nome,
            sobrenome: sobrenome,
            email: email,
            cpf: formatarCpf($('cpf').value),
            nascimento: nascimento,
            telefone: $('telefone').value.trim(),
            convite: codigo,
            criadoEm: firebase.database.ServerValue.TIMESTAMP
        });
    }

    // 2) Cadastro
    form.addEventListener('submit', function (e) {
        e.preventDefault();
        erro.textContent = '';
        var nome = $('nome').value.trim(), sobrenome = $('sobrenome').value.trim();
        var email = $('email').value.trim().toLowerCase();
        var nascimento = dataIso($('nascimento').value.trim());
        if (!nome || !sobrenome) { erro.textContent = 'Preencha nome e sobrenome.'; return; }
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { erro.textContent = 'Digite um e-mail válido.'; return; }
        if (!cpfValido($('cpf').value)) { erro.textContent = 'CPF inválido. Confira os números.'; return; }
        if (nascimento === null) { erro.textContent = 'Data de nascimento inválida (use dd/mm/aaaa).'; return; }
        if (!social && $('senha').value.length < 6) { erro.textContent = 'A senha precisa de pelo menos 6 caracteres.'; return; }
        if (!social && $('senha').value !== $('senha2').value) { erro.textContent = 'As senhas não são iguais.'; return; }

        botao.disabled = true;
        botao.classList.add('carregando');
        var falhou = function (falha) {
            botao.disabled = false;
            botao.classList.remove('carregando');
            erro.textContent = (falha && MENSAGENS[falha.code]) || (falha && !falha.code && falha.message) ||
                'Não foi possível concluir o cadastro. Tente de novo.';
        };
        if (social) {
            var u = social.usuario;
            window.Verificacao.verificar()
                .then(function () { return u.displayName ? null : u.updateProfile({ displayName: nome + ' ' + sobrenome }); })
                .then(function () { return salvarAluno(u, nome, sobrenome, email, nascimento); })
                .then(function () { return enviarBoasVindas(u, nome, email, ''); })
                .then(function () { window.location.href = './mentoria'; })
                .catch(falhou);
            return;
        }
        window.Verificacao.verificar()
            .then(function () { return firebase.auth().createUserWithEmailAndPassword(email, $('senha').value); })
            .then(function (cred) {
                return cred.user.updateProfile({ displayName: nome + ' ' + sobrenome }).then(function () {
                    return salvarAluno(cred.user, nome, sobrenome, email, nascimento);
                }).then(function () { return enviarBoasVindas(cred.user, nome, email, $('senha').value); });
            })
            .then(function () { window.location.href = './mentoria'; })
            .catch(falhou);
    });
    // E-mail de boas-vindas (Resend, pela API da Vercel). Não trava o cadastro se falhar.
    function enviarBoasVindas(usuario, nome, email, senha) {
        var base = (window.API_BASE || '').replace(/\/$/, '');
        var envio = usuario.getIdToken().then(function (token) {
            return fetch(base + '/api/email-boas-vindas', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
                body: JSON.stringify({ nome: nome, email: email, senha: senha })
            });
        }).then(function (r) {
            if (!r.ok) { console.warn('E-mail de boas-vindas não enviado (HTTP ' + r.status + ').'); }
        }).catch(function (e) { console.warn('E-mail de boas-vindas não enviado:', e && e.message); });
        var limite = new Promise(function (ok) { setTimeout(ok, 6000); });
        return Promise.race([envio, limite]);
    }
})();

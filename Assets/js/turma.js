/*
 * turma.js - tela "Quem está estudando?" (turma.html), no estilo da escolha de perfis da Netflix.
 * Quem entra com o e-mail da turma cai aqui. O aluno escolhe o próprio perfil e digita a
 * própria senha; no primeiro acesso clica em "Novo aluno" e preenche nome completo, CPF,
 * WhatsApp, e-mail, senha e foto (opcional). Depois disso é um aluno normal da plataforma.
 * Veja turma-comum.js para a estrutura no banco.
 */
(function () {
    'use strict';

    var $ = function (id) { return document.getElementById(id); };
    var T = window.Turma;
    var authTurma = T.app().auth();
    var dbTurma = T.app().database();
    var authAluno = firebase.auth();
    var dbAluno = firebase.database();

    var turma = null;     // dados de /turmas/{uid}
    var uidTurma = null;
    var perfilAberto = null;
    var fotoNova = '';    // data URL 256x256 do primeiro acesso
    var conferiuAluno = false;

    var CORES = ['#e8b130', '#5b8def', '#e0607e', '#34c48b', '#a27ce6', '#f08c4a', '#3fb6c8', '#c9c04a'];

    function status(msg) { $('status').textContent = msg || ''; $('status').hidden = !msg; }

    function iniciais(nome) {
        var p = String(nome || '').trim().split(/\s+/).filter(Boolean);
        return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
    }

    function corDe(texto) {
        var h = 0;
        String(texto || '').split('').forEach(function (c) { h = (h * 31 + c.charCodeAt(0)) >>> 0; });
        return CORES[h % CORES.length];
    }

    function preencherAvatar(caixa, perfil) {
        caixa.textContent = '';
        caixa.style.background = '';
        if (perfil.foto) {
            var img = document.createElement('img');
            img.src = perfil.foto;
            img.alt = '';
            caixa.appendChild(img);
        } else {
            caixa.style.background = corDe(perfil.uid || perfil.nome);
            caixa.textContent = iniciais(perfil.nome);
        }
    }

    function primeiroNome(nome) {
        var p = String(nome || '').trim().split(/\s+/);
        return p.length > 1 ? p[0] + ' ' + p[p.length - 1] : p[0];
    }

    function mascararEmail(email) {
        var m = /^([^@]{1,2})[^@]*(@.*)$/.exec(email || '');
        return m ? m[1] + '***' + m[2] : email;
    }

    // ---------- Sessão da turma ----------
    authTurma.onAuthStateChanged(function (usuario) {
        if (usuario) { carregarTurma(usuario); return; }
        if (conferiuAluno) { window.location.href = './login'; return; }
        conferiuAluno = true;
        // Pode ter entrado com o e-mail da turma no login principal: passa a sessão para cá
        var parar = authAluno.onAuthStateChanged(function (u) {
            parar();
            if (!u) { window.location.href = './login'; return; }
            T.ehTurma(dbAluno, u.uid).then(function (sim) {
                if (!sim) { window.location.href = './mentoria'; return; }
                return authTurma.updateCurrentUser(u).then(function () { return authAluno.signOut(); });
            }).catch(function () { window.location.href = './login'; });
        });
    });

    function carregarTurma(usuario) {
        uidTurma = usuario.uid;
        $('sair-turma').hidden = false;
        dbTurma.ref('turmas/' + uidTurma).on('value', function (s) {
            turma = s.val();
            if (!turma) {
                status('Este e-mail não é de uma turma. Entre pela página de login.');
                $('tela-perfis').hidden = true;
                return;
            }
            if (turma.ativa === false) {
                status('Esta turma está desativada. Fale com o professor.');
                $('tela-perfis').hidden = true;
                return;
            }
            status('');
            desenhar();
        }, function () {
            status('Não foi possível carregar a turma. Recarregue a página.');
        });
    }

    $('sair-turma').addEventListener('click', function () {
        Promise.all([authTurma.signOut(), authAluno.signOut()]).then(function () { window.location.href = './login'; });
    });

    // ---------- Grade de perfis ----------
    function perfisOrdenados() {
        var p = turma.perfis || {};
        return Object.keys(p).sort().map(function (k) { var v = p[k] || {}; v.chave = k; return v; });
    }

    function limite() { return Math.min(Number(turma.limite) || T.LIMITE_MAXIMO, T.LIMITE_MAXIMO); }

    function desenhar() {
        var grade = $('grade');
        grade.textContent = '';
        var perfis = perfisOrdenados();
        $('nome-turma').textContent = turma.nome || 'Turma';
        $('vagas').textContent = perfis.length + ' de ' + limite() + ' alunos';
        perfis.forEach(function (p) {
            var li = document.createElement('li');
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 't-perfil';
            var av = document.createElement('span');
            av.className = 't-avatar';
            preencherAvatar(av, p);
            var nome = document.createElement('span');
            nome.className = 't-nome';
            nome.textContent = primeiroNome(p.nome);
            b.title = p.nome || '';
            b.appendChild(av);
            b.appendChild(nome);
            b.addEventListener('click', function () { abrirSenha(p); });
            li.appendChild(b);
            grade.appendChild(li);
        });
        if (perfis.length < limite()) {
            var li = document.createElement('li');
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 't-perfil t-perfil--novo';
            b.innerHTML = '<span class="t-avatar t-avatar--novo" aria-hidden="true">+</span><span class="t-nome">Novo aluno</span>';
            b.addEventListener('click', abrirNovo);
            li.appendChild(b);
            grade.appendChild(li);
        }
        $('tela-perfis').hidden = false;
    }

    // ---------- Janelas ----------
    document.querySelectorAll('[data-fechar]').forEach(function (b) {
        b.addEventListener('click', function () { b.closest('dialog').close(); });
    });
    document.querySelectorAll('[data-mostrar]').forEach(function (b) {
        b.addEventListener('click', function () {
            var i = $(b.dataset.mostrar);
            var mostrar = i.type === 'password';
            i.type = mostrar ? 'text' : 'password';
            b.textContent = mostrar ? 'Ocultar' : 'Mostrar';
        });
    });

    function carregando(botao, sim) {
        botao.disabled = sim;
        botao.classList.toggle('carregando', sim);
    }

    // ---------- Entrar no perfil ----------
    function abrirSenha(p) {
        perfilAberto = p;
        preencherAvatar($('senha-avatar'), p);
        $('senha-nome').textContent = p.nome || '';
        $('senha-perfil').value = '';
        $('erro-senha').textContent = '';
        $('ok-senha').textContent = '';
        $('janela-senha').showModal();
        $('senha-perfil').focus();
    }

    var MSG_LOGIN = {
        'auth/wrong-password': 'Senha incorreta.',
        'auth/invalid-credential': 'Senha incorreta.',
        'auth/invalid-login-credentials': 'Senha incorreta.',
        'auth/user-not-found': 'Este perfil não foi encontrado. Fale com o professor.',
        'auth/user-disabled': 'Este perfil foi desativado. Fale com o professor.',
        'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos e tente de novo.',
        'auth/network-request-failed': 'Sem conexão. Verifique sua internet.'
    };

    $('form-senha').addEventListener('submit', function (e) {
        e.preventDefault();
        var p = perfilAberto;
        var senha = $('senha-perfil').value;
        $('erro-senha').textContent = '';
        if (!p || !senha) { $('erro-senha').textContent = 'Digite a sua senha.'; return; }
        var botao = $('entrar-perfil');
        carregando(botao, true);
        authAluno.signInWithEmailAndPassword(p.email, senha).then(function (cred) {
            if (cred.user.uid !== p.uid) {
                return authAluno.signOut().then(function () { throw { code: 'auth/user-not-found' }; });
            }
            window.location.href = './mentoria';
        }).catch(function (erro) {
            carregando(botao, false);
            $('erro-senha').textContent = (erro && MSG_LOGIN[erro.code]) || 'Não foi possível entrar. Tente de novo.';
        });
    });

    $('esqueci-senha').addEventListener('click', function () {
        var p = perfilAberto, b = this;
        if (!p) { return; }
        b.disabled = true;
        authAluno.sendPasswordResetEmail(p.email)
            .then(function () { $('ok-senha').textContent = 'Enviamos um link para criar uma senha nova em ' + mascararEmail(p.email) + '.'; })
            .catch(function () { $('ok-senha').textContent = 'Não foi possível enviar agora. Tente mais tarde.'; })
            .then(function () { b.disabled = false; });
    });

    // ---------- Primeiro acesso (novo perfil) ----------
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
    $('novo-cpf').addEventListener('input', function () { this.value = formatarCpf(this.value); });
    $('novo-whatsapp').addEventListener('input', function () { this.value = formatarTelefone(this.value); });

    function mostrarFotoNova() {
        var caixa = $('novo-foto-previa');
        if (fotoNova) { preencherAvatar(caixa, { foto: fotoNova }); }
        else { caixa.style.background = ''; caixa.textContent = '+'; }
        $('novo-foto-remover').hidden = !fotoNova;
    }

    $('novo-foto').addEventListener('change', function () {
        var arq = this.files && this.files[0];
        this.value = '';
        if (!arq) { return; }
        T.reduzirFoto(arq, 256, 0.82).then(function (url) {
            fotoNova = url;
            $('erro-novo').textContent = '';
            mostrarFotoNova();
        }).catch(function (e) { $('erro-novo').textContent = e.message; });
    });
    $('novo-foto-remover').addEventListener('click', function () { fotoNova = ''; mostrarFotoNova(); });

    function abrirNovo() {
        $('form-novo').reset();
        fotoNova = '';
        mostrarFotoNova();
        $('erro-novo').textContent = '';
        carregando($('salvar-novo'), false);
        $('janela-novo').showModal();
        $('novo-nome').focus();
    }

    var MSG_CADASTRO = {
        'auth/invalid-email': 'E-mail inválido.',
        'auth/weak-password': 'A senha precisa de pelo menos 6 caracteres.',
        'auth/network-request-failed': 'Sem conexão. Verifique sua internet.',
        'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos.',
        'auth/wrong-password': 'Este e-mail já tem cadastro na plataforma. Digite a senha dessa conta ou use outro e-mail.',
        'auth/invalid-credential': 'Este e-mail já tem cadastro na plataforma. Digite a senha dessa conta ou use outro e-mail.',
        'auth/invalid-login-credentials': 'Este e-mail já tem cadastro na plataforma. Digite a senha dessa conta ou use outro e-mail.'
    };

    // Cria a conta do aluno; se o e-mail já tiver conta, entra nela com a senha digitada
    function criarOuEntrar(email, senha) {
        return authAluno.createUserWithEmailAndPassword(email, senha).then(function (cred) {
            return { usuario: cred.user, nova: true };
        }).catch(function (erro) {
            if (!erro || erro.code !== 'auth/email-already-in-use') { throw erro; }
            return authAluno.signInWithEmailAndPassword(email, senha).then(function (cred) {
                return { usuario: cred.user, nova: false };
            });
        });
    }

    // Ocupa a primeira vaga livre (p01, p02...). Se outro aluno pegar a mesma vaga ao mesmo tempo, tenta a próxima.
    function ocuparVaga(dados) {
        var ocupadas = turma.perfis || {};
        var livres = [];
        for (var n = 1; n <= limite(); n++) {
            var k = T.chaveVaga(n);
            if (!ocupadas[k]) { livres.push(k); }
        }
        function tentar(i) {
            if (i >= livres.length) { return Promise.reject(new Error('A turma já está completa (' + limite() + ' alunos). Fale com o professor.')); }
            return dbTurma.ref('turmas/' + uidTurma + '/perfis/' + livres[i]).set(dados)
                .then(function () { return livres[i]; })
                .catch(function () { return tentar(i + 1); });
        }
        return tentar(0);
    }

    $('form-novo').addEventListener('submit', function (e) {
        e.preventDefault();
        var erroEl = $('erro-novo');
        erroEl.textContent = '';
        var nomeCompleto = $('novo-nome').value.trim().replace(/\s+/g, ' ');
        var partes = nomeCompleto.split(' ');
        var cpf = $('novo-cpf').value;
        var whatsapp = $('novo-whatsapp').value.trim();
        var email = $('novo-email').value.trim().toLowerCase();
        var senha = $('novo-senha').value;
        if (partes.length < 2) { erroEl.textContent = 'Digite o nome completo (nome e sobrenome).'; $('novo-nome').focus(); return; }
        if (!cpfValido(cpf)) { erroEl.textContent = 'CPF inválido. Confira os números.'; $('novo-cpf').focus(); return; }
        if (whatsapp.replace(/\D/g, '').length < 10) { erroEl.textContent = 'Digite o WhatsApp com DDD.'; $('novo-whatsapp').focus(); return; }
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { erroEl.textContent = 'Digite um e-mail válido.'; $('novo-email').focus(); return; }
        if (senha.length < 6) { erroEl.textContent = 'A senha precisa de pelo menos 6 caracteres.'; $('novo-senha').focus(); return; }
        if (senha !== $('novo-senha2').value) { erroEl.textContent = 'As senhas não são iguais.'; $('novo-senha2').focus(); return; }
        var jaNaTurma = perfisOrdenados().some(function (p) { return (p.email || '').toLowerCase() === email; });
        if (jaNaTurma) { erroEl.textContent = 'Este e-mail já tem um perfil nesta turma. Clique no seu perfil para entrar.'; return; }
        if (!turma || perfisOrdenados().length >= limite()) { erroEl.textContent = 'A turma já está completa. Fale com o professor.'; return; }

        var botao = $('salvar-novo');
        carregando(botao, true);
        var conta = null, vaga = null;

        criarOuEntrar(email, senha)
            .then(function (r) {
                conta = r;
                if (r.nova) { return null; }
                return dbAluno.ref('alunos/' + r.usuario.uid + '/turma').once('value').then(function (s) {
                    if (s.exists()) { throw new Error('Este e-mail já está em uma turma. Fale com o professor.'); }
                });
            })
            .then(function () { return T.miniatura(fotoNova); })
            .then(function (mini) {
                var dadosPerfil = { uid: conta.usuario.uid, nome: nomeCompleto, email: email, criadoEm: firebase.database.ServerValue.TIMESTAMP };
                if (mini) { dadosPerfil.foto = mini; }
                return ocuparVaga(dadosPerfil);
            })
            .then(function (k) {
                vaga = k;
                var dados = {
                    nome: partes[0],
                    sobrenome: partes.slice(1).join(' '),
                    email: email,
                    cpf: formatarCpf(cpf),
                    telefone: whatsapp,
                    turma: uidTurma,
                    perfil: vaga
                };
                if (fotoNova) { dados.foto = fotoNova; }
                if (conta.nova) { dados.criadoEm = firebase.database.ServerValue.TIMESTAMP; }
                var ref = dbAluno.ref('alunos/' + conta.usuario.uid);
                return ref.update(dados).catch(function () { return ref.update(dados); });
            })
            .then(function () {
                return conta.usuario.displayName ? null : conta.usuario.updateProfile({ displayName: nomeCompleto }).catch(function () {});
            })
            .then(function () { return conta.nova ? enviarBoasVindas(conta.usuario, partes[0], email, senha) : null; })
            .then(function () { window.location.href = './mentoria'; })
            .catch(function (erro) {
                carregando(botao, false);
                erroEl.textContent = (erro && MSG_CADASTRO[erro.code]) || (erro && !erro.code && erro.message) ||
                    'Não foi possível criar o perfil. Tente de novo.';
                // Conta criada agora e sem vaga: desfaz para o aluno poder tentar de novo
                var desfazer = conta && conta.nova && !vaga ? conta.usuario.delete().catch(function () {}) : Promise.resolve();
                desfazer.then(function () { return authAluno.signOut(); }).catch(function () {});
            });
    });

    // E-mail de boas-vindas com o login do perfil (Resend, pela API da Vercel). Não trava se falhar.
    function enviarBoasVindas(usuario, nome, email, senha) {
        var base = (window.API_BASE || '').replace(/\/$/, '');
        var envio = usuario.getIdToken().then(function (token) {
            return fetch(base + '/api/email-boas-vindas', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
                body: JSON.stringify({ nome: nome, email: email, senha: senha })
            });
        }).catch(function () {});
        return Promise.race([envio, new Promise(function (ok) { setTimeout(ok, 6000); })]);
    }
})();

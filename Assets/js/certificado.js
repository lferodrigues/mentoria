/*
 * certificado.js
 * Gera o certificado do aluno logado quando ele concluiu todas as aulas visíveis.
 * Dados usados:
 *   /alunos/{uid}     -> nome, sobrenome, CPF (cadastro do aluno)
 *   /aulas            -> lista de aulas e duração (soma = carga horária)
 *   /progresso/{uid}  -> aulas concluídas e data da última conclusão
 */
(function () {
    'use strict';

    var $ = function (id) { return document.getElementById(id); };
    var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho',
        'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

    function dataPorExtenso(ms) {
        var d = new Date(ms);
        return d.getDate() + ' de ' + MESES[d.getMonth()] + ' de ' + d.getFullYear();
    }

    function formatarCpf(v) {
        var n = String(v || '').replace(/\D/g, '');
        return n.length === 11 ? n.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : String(v || '');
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

    // Carga horária: soma das durações (segundos), arredondada para horas inteiras (mínimo 1)
    function textoHoras(segundos) {
        var horas = Math.max(1, Math.round(segundos / 3600));
        return horas + (horas === 1 ? ' hora' : ' horas');
    }

    function status(msg, mostrarVoltar) {
        $('tela-status').hidden = false;
        $('tela-dados').hidden = true;
        $('mensagem').textContent = msg;
        $('voltar').hidden = !mostrarVoltar;
    }

    var usuario, aulas, progresso;

    firebase.auth().onAuthStateChanged(function (u) {
        if (!u) { window.location.href = './login'; return; }
        usuario = u;
        var db = firebase.database();
        Promise.all([
            db.ref('aulas').orderByChild('ordem').once('value'),
            db.ref('progresso/' + u.uid).once('value'),
            db.ref('alunos/' + u.uid).once('value')
        ]).then(function (r) {
            aulas = [];
            r[0].forEach(function (f) {
                var a = f.val();
                if (a && !a.oculta && a.url && a.titulo) {
                    aulas.push({ id: f.key, titulo: a.titulo, duracao: Number(a.duracao) || 0 });
                }
            });
            progresso = r[1].val() || {};
            var aluno = r[2].val() || {};

            if (!aulas.length) { status('Ainda não há aulas cadastradas.', true); return; }
            var feitas = aulas.filter(function (a) { return progresso[a.id]; }).length;
            if (feitas < aulas.length) {
                status('Você concluiu ' + feitas + ' de ' + aulas.length + ' aulas. Conclua todas para gerar o certificado.', true);
                return;
            }
            if (!aluno.nome || !aluno.sobrenome || !aluno.cpf) {
                pedirDados(aluno);
                return;
            }
            mostrarCertificado(aluno);
        }).catch(function (erro) {
            console.error(erro);
            status('Não foi possível carregar seus dados. Tente novamente mais tarde.', true);
        });
    });

    function pedirDados(aluno) {
        $('tela-status').hidden = true;
        $('tela-dados').hidden = false;
        $('d-nome').value = aluno.nome || (usuario.displayName || '').split(' ')[0] || '';
        $('d-sobrenome').value = aluno.sobrenome || (usuario.displayName || '').split(' ').slice(1).join(' ');
        $('d-cpf').value = aluno.cpf || '';
        $('d-nascimento').value = aluno.nascimento || '';
        $('d-telefone').value = aluno.telefone || '';
    }

    $('form-dados').addEventListener('submit', function (e) {
        e.preventDefault();
        var cpf = $('d-cpf').value;
        if (!cpfValido(cpf)) { $('erro-dados').textContent = 'CPF inválido. Confira os números.'; return; }
        var dados = {
            nome: $('d-nome').value.trim(),
            sobrenome: $('d-sobrenome').value.trim(),
            cpf: formatarCpf(cpf),
            nascimento: $('d-nascimento').value || '',
            telefone: $('d-telefone').value.trim(),
            email: usuario.email || ''
        };
        firebase.database().ref('alunos/' + usuario.uid).update(dados)
            .then(function () { mostrarCertificado(dados); })
            .catch(function () { $('erro-dados').textContent = 'Não foi possível salvar. Tente de novo.'; });
    });

    function mostrarCertificado(aluno) {
        var total = aulas.reduce(function (s, a) { return s + a.duracao; }, 0);
        var horas = textoHoras(total);
        var conclusao = aulas.reduce(function (m, a) { return Math.max(m, Number(progresso[a.id]) || 0); }, 0) || Date.now();

        $('c-nome').textContent = (aluno.nome + ' ' + aluno.sobrenome).trim();
        $('c-texto').textContent = 'portador(a) do CPF ' + formatarCpf(aluno.cpf) +
            ', concluiu a Mentoria Completa de Informática, ministrada pelo professor Felipe Rodrigues, ' +
            'com carga horária total de ' + horas + ', em ' + dataPorExtenso(conclusao) + '.';
        $('c-emissao').textContent = new Date().toLocaleDateString('pt-BR');
        $('c-codigo').textContent = usuario.uid.slice(0, 8).toUpperCase() + '-' + new Date(conclusao).toISOString().slice(0, 10).replace(/-/g, '');
        $('c-horas-verso').textContent = horas;

        var ol = $('c-conteudo');
        ol.textContent = '';
        aulas.forEach(function (a) {
            var li = document.createElement('li');
            li.textContent = a.titulo.replace(/^Aula\s+\d+\s*[-–:]\s*/i, '');
            ol.appendChild(li);
        });

        // Registra a primeira emissão (o painel do administrador mostra quem já gerou)
        if (!aluno.certificadoEm) firebase.database().ref('alunos/' + usuario.uid + '/certificadoEm').set(firebase.database.ServerValue.TIMESTAMP).catch(function () {});

        $('tela-status').hidden = true;
        $('tela-dados').hidden = true;
        $('acoes').hidden = false;
        $('certificado').hidden = false;
        document.title = 'Certificado - ' + $('c-nome').textContent;
    }
})();

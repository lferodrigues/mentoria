/*
 * certificado.js
 * Mostra o certificado de código ?c=CODIGO (curso completo ou módulo), pronto para
 * imprimir / salvar em PDF. Os dados vêm de /certificados/{codigo}, o mesmo registro
 * que a página de validação (QR code) consulta.
 * Sem código: leva o aluno para "Meus certificados".
 */
(function () {
    'use strict';

    var $ = function (id) { return document.getElementById(id); };
    var C = window.Certificados;
    var codigo = (new URLSearchParams(window.location.search).get('c') || '').trim().toUpperCase();

    function status(msg) {
        $('tela-status').hidden = false;
        $('mensagem').textContent = msg;
        $('voltar').hidden = false;
    }

    if (!/^[A-Z0-9]{12}$/.test(codigo)) {
        firebase.auth().onAuthStateChanged(function (u) {
            window.location.href = u ? './certificados' : './login';
        });
        return;
    }

    firebase.database().ref('certificados/' + codigo).once('value').then(function (snap) {
        var cert = snap.val();
        if (!cert) { status('Certificado não encontrado. Confira o código.'); return; }
        mostrar(cert);
    }).catch(function (erro) {
        console.error(erro);
        status('Não foi possível carregar o certificado. Tente novamente mais tarde.');
    });

    function mostrar(cert) {
        var horas = C.textoHoras(cert.segundos);
        var data = C.dataPorExtenso(cert.conclusao || Date.now());
        var cpf = cert.cpf ? 'portador(a) do CPF ' + cert.cpf + ', ' : '';
        var ehModulo = cert.tipo === 'modulo';

        $('c-sobretitulo').textContent = ehModulo ? C.NOME_CURSO + ' · Módulo' : C.NOME_CURSO;
        $('c-titulo').textContent = ehModulo ? 'Certificado de Módulo' : 'Certificado de Conclusão';
        $('c-nome').textContent = cert.nome;
        $('c-texto').textContent = ehModulo
            ? cpf + 'concluiu o módulo "' + cert.titulo + '" da ' + C.NOME_CURSO + ', ministrada pelo professor Felipe Rodrigues, com carga horária de ' + horas + ', em ' + data + '.'
            : cpf + 'concluiu a ' + C.NOME_CURSO + ', ministrada pelo professor Felipe Rodrigues, com carga horária total de ' + horas + ', em ' + data + '.';
        $('c-emissao').textContent = new Date(cert.emitidoEm || Date.now()).toLocaleDateString('pt-BR');
        $('c-codigo').textContent = codigo;
        $('c-site').textContent = window.location.host + '/validar';
        $('c-horas-verso').textContent = horas;
        $('c-titulo-verso').textContent = ehModulo ? 'Conteúdo do módulo: ' + cert.titulo : 'Conteúdo programático';

        var link = C.linkValidacao(codigo);
        C.desenharQr($('c-qr'), link);
        $('link-validar').href = './validar?c=' + codigo;

        var ol = $('c-conteudo');
        ol.textContent = '';
        var aulas = Object.keys(cert.aulas || {}).map(function (k) { return cert.aulas[k]; })
            .sort(function (a, b) { return (a.ordem || 0) - (b.ordem || 0); });
        aulas.forEach(function (a) {
            var li = document.createElement('li');
            li.textContent = String(a.titulo || '').replace(/^Aula\s+\d+\s*[-–:]\s*/i, '');
            ol.appendChild(li);
        });

        $('tela-status').hidden = true;
        $('acoes').hidden = false;
        $('certificado').hidden = false;
        document.title = (ehModulo ? 'Certificado - ' + cert.titulo + ' - ' : 'Certificado - ') + cert.nome;
    }
})();

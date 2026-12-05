/*
 * certificado.js
 * Mostra o certificado de código ?c=CODIGO (curso completo ou módulo), pronto para
 * imprimir / salvar em PDF. Os dados vêm de /certificados/{codigo}, o mesmo registro
 * que a página de validação (QR code) consulta. A assinatura e os dados do emissor
 * vêm de /certificadoConfig (definidos no painel admin, aba Certificado) e são lidos
 * na hora, por isso valem para todos os certificados, inclusive os já emitidos.
 * ?exemplo=1 mostra um certificado de exemplo (pré-visualização do admin).
 * Sem código: leva o aluno para "Meus certificados".
 */
(function () {
    'use strict';

    var $ = function (id) { return document.getElementById(id); };
    var C = window.Certificados;
    var params = new URLSearchParams(window.location.search);
    var exemplo = params.get('exemplo') === '1';
    var codigo = (params.get('c') || '').trim().toUpperCase();

    function status(msg) {
        $('tela-status').hidden = false;
        $('mensagem').textContent = msg;
        $('voltar').hidden = false;
    }

    function lerConfig() {
        return firebase.database().ref('certificadoConfig').once('value')
            .then(function (s) { return s.val() || {}; })
            .catch(function () { return {}; });
    }

    if (exemplo) {
        codigo = 'EXEMPLO2026AB';
        lerConfig().then(function (cfg) {
            mostrar({
                tipo: 'curso', titulo: C.NOME_CURSO, nome: 'Nome do Aluno Exemplo',
                cpf: '***.456.789-**', segundos: 72000, conclusao: Date.now(), emitidoEm: Date.now(),
                aulas: {
                    a: { ordem: 1, titulo: 'Introdução à informática' },
                    b: { ordem: 2, titulo: 'Windows e arquivos' },
                    c: { ordem: 3, titulo: 'Word, Excel e PowerPoint' },
                    d: { ordem: 4, titulo: 'Internet e segurança' }
                }
            }, cfg);
        });
        return;
    }

    if (!/^[A-Z0-9]{12}$/.test(codigo)) {
        firebase.auth().onAuthStateChanged(function (u) {
            window.location.href = u ? './certificados' : './login';
        });
        return;
    }

    Promise.all([firebase.database().ref('certificados/' + codigo).once('value'), lerConfig()]).then(function (r) {
        var cert = r[0].val();
        if (!cert) { status('Certificado não encontrado. Confira o código.'); return; }
        mostrar(cert, r[1]);
    }).catch(function (erro) {
        console.error(erro);
        status('Não foi possível carregar o certificado. Tente novamente mais tarde.');
    });

    function mostrar(cert, cfg) {
        var horas = C.textoHoras(cert.segundos);
        var data = C.dataPorExtenso(cert.conclusao || Date.now());
        var ehModulo = cert.tipo === 'modulo';
        var cpf = cert.cpf ? ', portador(a) do CPF ' + cert.cpf : '';

        if (window.Guilloche) {
            window.Guilloche.desenhar($('moldura'));
            window.Guilloche.desenhar($('moldura-verso'));
        }

        $('c-emissao').textContent = new Date(cert.emitidoEm || Date.now()).toLocaleDateString('pt-BR');
        $('c-codigo').textContent = codigo;
        $('c-codigo-verso').textContent = codigo;
        $('c-titulo').textContent = ehModulo ? 'de Conclusão de Módulo' : 'de Conclusão';
        $('c-nome').textContent = cert.nome;
        $('c-texto1').textContent = 'Certificamos que o(a) aluno(a)' + cpf + ', concluiu de forma completa ' +
            (ehModulo ? 'o módulo' : 'a');
        $('c-curso').textContent = ehModulo ? cert.titulo : C.NOME_CURSO;
        $('c-texto2').textContent = (ehModulo ? 'da ' + C.NOME_CURSO + ', ' : '') +
            'ministrada pelo professor Felipe Rodrigues, em ' + data + '.';
        $('c-horas').textContent = horas;
        $('c-horas-verso').textContent = horas;
        $('c-titulo-verso').textContent = ehModulo ? 'Conteúdo do módulo: ' + cert.titulo : 'Conteúdo programático';

        $('c-emissor').textContent = cfg.emissor || 'Prof. Felipe Rodrigues';
        $('c-documento').textContent = cfg.documento || '';
        $('c-documento').hidden = !cfg.documento;
        $('c-cargo').textContent = cfg.cargo || 'Professor e Instrutor';
        $('c-instrutor').textContent = cfg.instrutor || 'Felipe Rodrigues';
        if (cfg.assinatura) {
            $('c-assinatura').src = cfg.assinatura;
            $('c-assinatura').alt = 'Assinatura de ' + (cfg.instrutor || 'Felipe Rodrigues');
            $('c-assinatura').hidden = false;
            $('c-rubrica').hidden = true;
        }
        $('c-site').textContent = window.location.host + '/validar';

        C.desenharQr($('c-qr'), C.linkValidacao(codigo));
        $('link-validar').href = './validar?c=' + codigo;

        var ol = $('c-conteudo');
        ol.textContent = '';
        Object.keys(cert.aulas || {}).map(function (k) { return cert.aulas[k]; })
            .sort(function (a, b) { return (a.ordem || 0) - (b.ordem || 0); })
            .forEach(function (a) {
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

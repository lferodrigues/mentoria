/*
 * validar.js - página pública aberta pelo QR code do certificado (validar?c=CODIGO).
 * Mostra nome, CPF (parcial), tipo do certificado, carga horária e as aulas assistidas.
 */
(function () {
    'use strict';

    var $ = function (id) { return document.getElementById(id); };
    var C = window.Certificados;

    function data(ms) { return ms ? new Date(ms).toLocaleDateString('pt-BR') : '-'; }

    function invalido(codigo) {
        $('carregando').hidden = true;
        $('resultado').hidden = false;
        $('selo').className = 'selo-valido nao';
        $('selo-icone').textContent = '✕';
        $('selo-titulo').textContent = 'Certificado não encontrado';
        $('selo-sub').textContent = 'Nenhum certificado com o código ' + codigo + '. Confira se digitou certo.';
        $('dados').hidden = true;
        $('bloco-aulas').hidden = true;
    }

    function consultar(codigo) {
        codigo = String(codigo || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        $('codigo').value = codigo;
        if (!codigo) { return; }
        if (!/^[A-Z0-9]{12}$/.test(codigo)) { invalido(codigo); return; }
        $('carregando').hidden = false;
        $('resultado').hidden = true;
        firebase.database().ref('certificados/' + codigo).once('value').then(function (snap) {
            var cert = snap.val();
            if (!cert) { invalido(codigo); return; }
            var ehModulo = cert.tipo === 'modulo';
            $('carregando').hidden = true;
            $('resultado').hidden = false;
            $('selo').className = 'selo-valido ok';
            $('selo-icone').textContent = '✓';
            $('selo-titulo').textContent = 'Certificado válido';
            $('selo-sub').textContent = 'Emitido pela ' + C.NOME_CURSO + ' do professor Felipe Rodrigues.';
            $('dados').hidden = false;
            $('v-nome').textContent = cert.nome;
            $('v-cpf').textContent = cert.cpf || '-';
            $('v-titulo').textContent = ehModulo ? 'Módulo: ' + cert.titulo : cert.titulo + ' (curso completo)';
            $('v-horas').textContent = C.textoHoras(cert.segundos);
            $('v-conclusao').textContent = data(cert.conclusao);
            $('v-emissao').textContent = data(cert.emitidoEm);
            $('v-codigo').textContent = codigo;

            var aulas = Object.keys(cert.aulas || {}).map(function (k) { return cert.aulas[k]; })
                .sort(function (a, b) { return (a.ordem || 0) - (b.ordem || 0); });
            var ol = $('v-aulas');
            ol.textContent = '';
            aulas.forEach(function (a) {
                var li = document.createElement('li');
                li.textContent = a.titulo;
                ol.appendChild(li);
            });
            $('v-total').textContent = aulas.length;
            $('v-ver').href = './certificado?c=' + codigo;
            $('bloco-aulas').hidden = false;
            document.title = 'Certificado válido - ' + cert.nome;
        }).catch(function (erro) {
            console.warn(erro && erro.message);
            $('carregando').textContent = 'Não foi possível consultar agora. Tente novamente em instantes.';
        });
    }

    $('form-codigo').addEventListener('submit', function (e) {
        e.preventDefault();
        var c = $('codigo').value;
        history.replaceState(null, '', './validar?c=' + encodeURIComponent(c.trim().toUpperCase()));
        consultar(c);
    });

    consultar(new URLSearchParams(window.location.search).get('c'));
})();

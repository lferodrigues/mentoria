/*
 * site-dados.js
 * Lê as informações editáveis do site no Firebase Realtime Database (nó /site)
 * e aplica nas páginas públicas. Se o banco estiver vazio ou fora do ar,
 * a página continua mostrando o texto que já está no HTML.
 *
 * Marcações aceitas no HTML (a chave é o caminho dentro de /site):
 *   data-site-texto="landing/heroSubtitulo"  -> troca o texto do elemento
 *   data-site-realce="landing/heroTitulo"    -> troca o texto; *palavra* vira destaque colorido
 *   data-site-link="landing/linkCompra"      -> troca o href do link
 *   data-site-video="landing/videoApresentacao" -> troca o vídeo (aceita link comum do YouTube)
 *   data-site-opcional="mentoria/aviso"      -> mostra o elemento só se houver texto
 */
(function () {
    'use strict';

    // Endereço do banco. Precisa ser o mesmo de Assets/js/firebase-config.js.
    var DATABASE_URL = 'https://cursos-online-b4f4a-default-rtdb.firebaseio.com';

    function extrairIdYoutube(url) {
        var m = String(url).match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
        return m ? m[1] : null;
    }

    // Converte qualquer link de vídeo comum em um link que funciona dentro do player (iframe).
    function converterVideo(url) {
        url = String(url || '').trim();
        if (!url) { return ''; }
        var yt = extrairIdYoutube(url);
        if (yt) { return 'https://www.youtube.com/embed/' + yt; }
        var drive = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([A-Za-z0-9_-]+)/);
        if (drive) { return 'https://drive.google.com/file/d/' + drive[1] + '/preview'; }
        var vimeo = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
        if (vimeo) { return 'https://player.vimeo.com/video/' + vimeo[1]; }
        return /^https:\/\//i.test(url) ? url : '';
    }

    function miniatura(url) {
        var yt = extrairIdYoutube(url);
        return yt ? 'https://i.ytimg.com/vi/' + yt + '/mqdefault.jpg' : '';
    }

    function pegar(obj, caminho) {
        return caminho.split('/').reduce(function (o, k) { return o && o[k]; }, obj);
    }

    function linkSeguro(url) {
        url = String(url || '').trim();
        return /^(https?:\/\/|mailto:|tel:|\.\/|\/)/i.test(url) ? url : '';
    }

    function textoComRealce(el, texto) {
        el.textContent = '';
        String(texto).split(/\*([^*]+)\*/).forEach(function (parte, i) {
            if (!parte) { return; }
            if (i % 2 === 1) {
                var s = document.createElement('span');
                s.className = 'realce';
                s.textContent = parte;
                el.appendChild(s);
            } else {
                el.appendChild(document.createTextNode(parte));
            }
        });
    }

    function aplicar(dados) {
        if (!dados) { return; }
        document.querySelectorAll('[data-site-texto]').forEach(function (el) {
            var v = pegar(dados, el.getAttribute('data-site-texto'));
            if (typeof v === 'string' && v.trim()) { el.textContent = v; }
        });
        document.querySelectorAll('[data-site-realce]').forEach(function (el) {
            var v = pegar(dados, el.getAttribute('data-site-realce'));
            if (typeof v === 'string' && v.trim()) { textoComRealce(el, v); }
        });
        document.querySelectorAll('[data-site-link]').forEach(function (el) {
            var v = linkSeguro(pegar(dados, el.getAttribute('data-site-link')));
            if (v) { el.setAttribute('href', v); }
        });
        document.querySelectorAll('[data-site-video]').forEach(function (el) {
            var v = converterVideo(pegar(dados, el.getAttribute('data-site-video')));
            if (v && v.indexOf('youtube.com/embed/') !== -1) { v += '?rel=0&playsinline=1'; }
            if (v && v !== el.getAttribute('src')) { el.setAttribute('src', v); }
        });
        document.querySelectorAll('[data-site-opcional]').forEach(function (el) {
            var v = pegar(dados, el.getAttribute('data-site-opcional'));
            if (typeof v === 'string' && v.trim()) {
                el.textContent = v;
                el.hidden = false;
                el.style.display = '';
            }
        });
    }

    function carregar() {
        if (!window.fetch) { return; }
        fetch(DATABASE_URL + '/site.json')
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(aplicar)
            .catch(function () { /* mantém o conteúdo original do HTML */ });
    }

    window.SiteDados = {
        DATABASE_URL: DATABASE_URL,
        converterVideo: converterVideo,
        miniatura: miniatura,
        extrairIdYoutube: extrairIdYoutube,
        aplicar: aplicar
    };

    if (!window.SITE_DADOS_SEM_AUTO) {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', carregar);
        } else {
            carregar();
        }
    }
})();

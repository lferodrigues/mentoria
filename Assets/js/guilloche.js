/*
 * guilloche.js - desenha a moldura ornamentada do certificado (estilo "guilhoché"),
 * gerada por linhas senoidais e rosetas em SVG. Nada de imagem externa: imprime nítido.
 * Uso: Guilloche.desenhar(svgElement)  (viewBox 0 0 297 210, em milímetros)
 */
(function () {
    'use strict';

    var NS = 'http://www.w3.org/2000/svg';
    var W = 297, H = 210, B = 15; // largura da faixa da moldura

    function el(nome, attrs, pai) {
        var e = document.createElementNS(NS, nome);
        Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
        if (pai) { pai.appendChild(e); }
        return e;
    }

    function caminho(pontos) {
        return pontos.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(2) + ' ' + p[1].toFixed(2); }).join('');
    }

    // Faixa de ondas entrelaçadas ao longo de um segmento reto
    function faixaOndas(g, x0, y0, x1, y1, largura, ondas, comprimento, cor, espessura, opacidade) {
        var dx = x1 - x0, dy = y1 - y0, L = Math.sqrt(dx * dx + dy * dy);
        var ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
        for (var k = 0; k < ondas; k++) {
            var fase = (k / ondas) * Math.PI * 2;
            var pts = [];
            for (var s = 0; s <= L; s += 0.6) {
                var a = (largura / 2) * Math.sin((s / comprimento) * Math.PI * 2 + fase) *
                    (0.75 + 0.25 * Math.cos((s / (comprimento * 3.1)) * Math.PI * 2 + fase / 2));
                pts.push([x0 + ux * s + nx * a, y0 + uy * s + ny * a]);
            }
            el('path', { d: caminho(pts), fill: 'none', stroke: cor, 'stroke-width': espessura, opacity: opacidade }, g);
        }
    }

    // Roseta (hipotrocoide), como as de cédulas
    function roseta(g, cx, cy, R, r, d, voltas, cor, espessura, opacidade) {
        var pts = [];
        var passos = 900 * voltas;
        for (var i = 0; i <= passos; i++) {
            var t = (i / passos) * Math.PI * 2 * voltas;
            pts.push([
                cx + (R - r) * Math.cos(t) + d * Math.cos(((R - r) / r) * t),
                cy + (R - r) * Math.sin(t) - d * Math.sin(((R - r) / r) * t)
            ]);
        }
        el('path', { d: caminho(pts), fill: 'none', stroke: cor, 'stroke-width': espessura, opacity: opacidade }, g);
    }

    // Fita ondulada que atravessa o fundo
    function fita(g, y, amp, compr, inclinacao, linhas, cor, opacidade) {
        for (var k = 0; k < linhas; k++) {
            var pts = [];
            var desloc = (k - linhas / 2) * 1.1;
            for (var x = -10; x <= W + 10; x += 1) {
                var yy = y + inclinacao * (x - W / 2) + amp * Math.sin((x / compr) * Math.PI * 2 + k * 0.09) + desloc * (1 + 0.5 * Math.sin(x / 40));
                pts.push([x, yy]);
            }
            el('path', { d: caminho(pts), fill: 'none', stroke: cor, 'stroke-width': 0.18, opacity: opacidade }, g);
        }
    }

    function desenhar(svg) {
        if (!svg) { return; }
        svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
        svg.setAttribute('preserveAspectRatio', 'none');
        svg.textContent = '';
        var defs = el('defs', {}, svg);

        var grad = el('linearGradient', { id: 'g-fundo', x1: '0', y1: '0', x2: '1', y2: '1' }, defs);
        el('stop', { offset: '0', 'stop-color': '#f7fbfd' }, grad);
        el('stop', { offset: '.5', 'stop-color': '#eef6f9' }, grad);
        el('stop', { offset: '1', 'stop-color': '#f8f4ea' }, grad);

        var gradFaixa = el('linearGradient', { id: 'g-faixa', x1: '0', y1: '0', x2: '1', y2: '1' }, defs);
        el('stop', { offset: '0', 'stop-color': '#1d3557' }, gradFaixa);
        el('stop', { offset: '.5', 'stop-color': '#2b4d78' }, gradFaixa);
        el('stop', { offset: '1', 'stop-color': '#1d3557' }, gradFaixa);

        // Recorte: só a faixa da moldura
        var clip = el('clipPath', { id: 'c-faixa' }, defs);
        el('path', {
            d: 'M0 0H' + W + 'V' + H + 'H0Z M' + B + ' ' + B + 'V' + (H - B) + 'H' + (W - B) + 'V' + B + 'Z',
            'clip-rule': 'evenodd'
        }, clip);
        var clipMiolo = el('clipPath', { id: 'c-miolo' }, defs);
        el('rect', { x: B, y: B, width: W - 2 * B, height: H - 2 * B }, clipMiolo);

        // Fundo
        el('rect', { x: 0, y: 0, width: W, height: H, fill: 'url(#g-fundo)' }, svg);

        // Fundo do miolo: fitas e roseta central bem suaves
        var miolo = el('g', { 'clip-path': 'url(#c-miolo)' }, svg);
        fita(miolo, 120, 18, 150, -0.28, 26, '#d9a441', 0.32);
        fita(miolo, 95, 14, 120, 0.22, 22, '#3f8fa6', 0.22);
        roseta(miolo, W / 2, H / 2 + 6, 62, 23, 40, 23, '#6aa9bd', 0.12, 0.35);
        roseta(miolo, W / 2, H / 2 + 6, 44, 17, 30, 17, '#d9a441', 0.12, 0.3);

        // Faixa da moldura
        var faixa = el('g', { 'clip-path': 'url(#c-faixa)' }, svg);
        el('rect', { x: 0, y: 0, width: W, height: H, fill: 'url(#g-faixa)' }, faixa);
        var m = B / 2;
        faixaOndas(faixa, -5, m, W + 5, m, B * 0.9, 9, 9, '#cfe0f2', 0.16, 0.85);
        faixaOndas(faixa, -5, H - m, W + 5, H - m, B * 0.9, 9, 9, '#cfe0f2', 0.16, 0.85);
        faixaOndas(faixa, m, -5, m, H + 5, B * 0.9, 9, 9, '#cfe0f2', 0.16, 0.85);
        faixaOndas(faixa, W - m, -5, W - m, H + 5, B * 0.9, 9, 9, '#cfe0f2', 0.16, 0.85);
        faixaOndas(faixa, -5, m, W + 5, m, B * 0.5, 5, 4.5, '#ffffff', 0.12, 0.5);
        faixaOndas(faixa, -5, H - m, W + 5, H - m, B * 0.5, 5, 4.5, '#ffffff', 0.12, 0.5);
        faixaOndas(faixa, m, -5, m, H + 5, B * 0.5, 5, 4.5, '#ffffff', 0.12, 0.5);
        faixaOndas(faixa, W - m, -5, W - m, H + 5, B * 0.5, 5, 4.5, '#ffffff', 0.12, 0.5);

        // Rosetas nos cantos
        [[m + 1, m + 1], [W - m - 1, m + 1], [m + 1, H - m - 1], [W - m - 1, H - m - 1]].forEach(function (c) {
            el('circle', { cx: c[0], cy: c[1], r: 11, fill: '#1d3557' }, svg);
            roseta(svg, c[0], c[1], 10, 3.7, 6, 37, '#e9cf8d', 0.14, 0.95);
            el('circle', { cx: c[0], cy: c[1], r: 11, fill: 'none', stroke: '#d9a441', 'stroke-width': 0.5 }, svg);
        });

        // Filetes dourados
        el('rect', { x: 0.8, y: 0.8, width: W - 1.6, height: H - 1.6, fill: 'none', stroke: '#d9a441', 'stroke-width': 0.6 }, svg);
        el('rect', { x: B, y: B, width: W - 2 * B, height: H - 2 * B, fill: 'none', stroke: '#d9a441', 'stroke-width': 0.8 }, svg);
        el('rect', { x: B + 2.2, y: B + 2.2, width: W - 2 * B - 4.4, height: H - 2 * B - 4.4, fill: 'none', stroke: '#1d3557', 'stroke-width': 0.25, opacity: 0.6 }, svg);
    }

    window.Guilloche = { desenhar: desenhar };
})();

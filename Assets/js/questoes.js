/*
 * questoes.js - banco de questões da área do aluno (/questoes).
 * As questões ficam em Assets/questoes/: index.json (lista de assuntos) e um arquivo
 * por assunto (01.json ... 28.json), carregado só quando o aluno abre o assunto.
 * Cada questão: { n, t (enunciado; código entre ```), o (alternativas A-D) ou ce:1
 * (Certo/Errado), g (gabarito), e (explicação), f (fonte, se adaptada), obs }.
 * As respostas do aluno ficam salvas neste navegador, separadas por conta.
 * Telas por endereço: #inicio, #tema/11, #praticar, #simulado.
 */
(function () {
    'use strict';

    var BASE = './Assets/questoes/';
    var $ = function (id) { return document.getElementById(id); };

    var indice = null;          // index.json
    var cacheTemas = {};        // id -> Promise<array de questões>
    var uid = 'anonimo';
    var respostas = {};         // n -> { m: letra marcada, a: 1|0, d: data }
    var filtroTipoInicio = 'todos';

    // Sessão de resolução aberta
    var sessao = null;          // { modo, temaId, todas:[q], lista:[q], pos, situacao, tipo, simulado:{...} }
    var marcada = null;         // letra escolhida antes de responder
    var respondida = false;

    // ---------------- utilidades ----------------
    function el(tag, classe, texto) {
        var e = document.createElement(tag);
        if (classe) { e.className = classe; }
        if (texto !== undefined && texto !== null) { e.textContent = texto; }
        return e;
    }
    function fmt(n) { return Number(n).toLocaleString('pt-BR'); }
    function pct(a, b) { return b ? Math.round(a / b * 100) : 0; }
    function embaralhar(v) {
        for (var i = v.length - 1; i > 0; i--) {
            var j = Math.floor(Math.random() * (i + 1));
            var t = v[i]; v[i] = v[j]; v[j] = t;
        }
        return v;
    }
    function tipoDe(q) { return q.ce ? 'ce' : 'me'; }
    function letras(q) { return q.ce ? ['C', 'E'] : ['A', 'B', 'C', 'D']; }
    function textoOpcao(q, i) { return q.ce ? (i === 0 ? 'Certo' : 'Errado') : q.o[i]; }

    // Texto com blocos de código entre ``` -> parágrafos e <pre>
    function renderTexto(alvo, texto) {
        alvo.textContent = '';
        String(texto || '').split('```').forEach(function (parte, i) {
            if (i % 2 === 1) {
                var pre = el('pre', 'qz-codigo');
                pre.appendChild(el('code', '', parte.replace(/^\n/, '').replace(/\n$/, '')));
                alvo.appendChild(pre);
                return;
            }
            parte.split('\n').forEach(function (linha) {
                if (linha.trim()) { alvo.appendChild(el('p', '', linha.trim())); }
            });
        });
    }

    // ---------------- armazenamento ----------------
    function chave(nome) { return 'questoes-' + nome + ':' + uid; }
    function carregarRespostas() {
        try { respostas = JSON.parse(localStorage.getItem(chave('respostas')) || '{}') || {}; } catch (e) { respostas = {}; }
    }
    function salvarRespostas() {
        try { localStorage.setItem(chave('respostas'), JSON.stringify(respostas)); } catch (e) {}
    }
    function ultimo() {
        try { return JSON.parse(localStorage.getItem(chave('ultimo')) || 'null'); } catch (e) { return null; }
    }
    function guardarUltimo(temaId, n) {
        try { localStorage.setItem(chave('ultimo'), JSON.stringify({ tema: temaId, n: n })); } catch (e) {}
    }

    // ---------------- dados ----------------
    function carregarIndice() {
        if (indice) { return Promise.resolve(indice); }
        return fetch(BASE + 'index.json').then(function (r) {
            if (!r.ok) { throw new Error('index'); }
            return r.json();
        }).then(function (j) { indice = j; return j; });
    }
    function temaPorId(id) {
        return indice.temas.filter(function (t) { return t.id === id; })[0] || null;
    }
    function temaDaQuestao(n) {
        return indice.temas.filter(function (t) { return n >= t.de && n <= t.ate; })[0] || null;
    }
    function carregarTema(id) {
        if (!cacheTemas[id]) {
            var t = temaPorId(id);
            cacheTemas[id] = fetch(BASE + t.arquivo).then(function (r) {
                if (!r.ok) { throw new Error('tema'); }
                return r.json();
            }).catch(function (e) { delete cacheTemas[id]; throw e; });
        }
        return cacheTemas[id];
    }
    function carregarVarios(ids) {
        return Promise.all(ids.map(carregarTema)).then(function (listas) {
            return [].concat.apply([], listas);
        });
    }

    // Estatística de um assunto a partir das respostas guardadas
    function estatistica(t, tipo) {
        var total = tipo === 'ce' ? t.ce : tipo === 'me' ? t.total - t.ce : t.total;
        var feitas = 0, certas = 0;
        for (var n = t.de; n <= t.ate; n++) {
            var r = respostas[n];
            if (!r) { continue; }
            if (tipo !== 'todos' && r.t && r.t !== tipo) { continue; }
            feitas++;
            if (r.a) { certas++; }
        }
        return { total: total, feitas: Math.min(feitas, total), certas: certas };
    }

    // ---------------- tela inicial ----------------
    function desenharInicio() {
        var lista = $('lista-temas');
        lista.textContent = '';
        var somaTotal = 0, somaFeitas = 0, somaCertas = 0;

        indice.temas.forEach(function (t, i) {
            var est = estatistica(t, filtroTipoInicio);
            somaFeitas += estatistica(t, 'todos').feitas;
            somaCertas += estatistica(t, 'todos').certas;
            somaTotal += t.total;
            if (!est.total) { return; }

            var li = el('li', 'qz-item');
            var completo = est.feitas >= est.total;
            var marco = el('span', 'qz-marco' + (completo ? ' completo' : est.feitas ? ' andamento' : ''));
            marco.style.setProperty('--p', pct(est.feitas, est.total));
            if (completo) {
                marco.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
            } else {
                marco.appendChild(el('span', '', est.feitas ? pct(est.feitas, est.total) + '%' : String(i + 1)));
            }
            marco.setAttribute('aria-hidden', 'true');
            li.appendChild(marco);

            var a = el('a', 'qz-cartao');
            a.href = '#tema/' + t.id + (filtroTipoInicio !== 'todos' ? '/' + filtroTipoInicio : '');
            var cab = el('div', 'qz-cartao-cab');
            cab.appendChild(el('strong', '', (i + 1) + '. ' + t.nome));
            cab.appendChild(el('span', 'qz-intervalo', 'Questões ' + fmt(t.de) + ' a ' + fmt(t.ate)));
            a.appendChild(cab);
            var meta = el('div', 'qz-cartao-meta');
            var s1 = el('span'); s1.appendChild(el('b', '', fmt(est.total))); s1.appendChild(document.createTextNode(' questões'));
            meta.appendChild(s1);
            if (filtroTipoInicio === 'todos' && t.ce) {
                var s2 = el('span'); s2.appendChild(el('b', '', fmt(t.ce))); s2.appendChild(document.createTextNode(' Certo ou Errado'));
                meta.appendChild(s2);
            }
            if (est.feitas) {
                var s3 = el('span', 'qz-feitas'); s3.appendChild(el('b', '', fmt(est.feitas))); s3.appendChild(document.createTextNode(' resolvidas · ' + pct(est.certas, est.feitas) + '% de acertos'));
                meta.appendChild(s3);
            }
            a.appendChild(meta);
            a.appendChild(el('span', 'qz-seta', '›'));
            a.lastChild.setAttribute('aria-hidden', 'true');
            li.appendChild(a);
            lista.appendChild(li);
        });

        $('qz-total').textContent = fmt(somaTotal) + ' questões';

        // Cartão "continue"
        var u = ultimo();
        var t = u && temaPorId(u.tema);
        if (t) {
            var est = estatistica(t, 'todos');
            $('hero-rotulo').textContent = 'Continue resolvendo';
            $('hero-titulo').textContent = t.nome;
            $('hero-meta').textContent = est.feitas ? fmt(est.feitas) + ' de ' + fmt(t.total) + ' resolvidas · ' + pct(est.certas, est.feitas) + '% de acertos' : 'Você parou na questão ' + fmt(u.n) + '.';
            $('hero-botao').textContent = 'Continuar resolvendo';
            $('hero-botao').href = '#tema/' + t.id;
        } else {
            var p = indice.temas[0];
            $('hero-rotulo').textContent = 'Comece a resolver';
            $('hero-titulo').textContent = p.nome;
            $('hero-meta').textContent = somaFeitas ? fmt(somaFeitas) + ' questões resolvidas · ' + pct(somaCertas, somaFeitas) + '% de acertos' : 'Marque a resposta, clique em Responder e veja a explicação.';
            $('hero-botao').textContent = 'Começar agora';
            $('hero-botao').href = '#tema/' + p.id;
        }
    }

    // ---------------- resolver ----------------
    function aplicarFiltros() {
        var s = sessao;
        s.lista = s.todas.filter(function (q) {
            if (s.tipo !== 'todos' && tipoDe(q) !== s.tipo) { return false; }
            var r = respostas[q.n];
            if (s.situacao === 'pendentes') { return !r; }
            if (s.situacao === 'erradas') { return r && !r.a; }
            return true;
        });
        document.querySelectorAll('[data-situacao]').forEach(function (b) {
            b.setAttribute('aria-pressed', b.getAttribute('data-situacao') === s.situacao ? 'true' : 'false');
        });
        $('q-tipo').value = s.tipo;
    }

    function abrirSessao(cfg) {
        sessao = {
            modo: cfg.modo, temaId: cfg.temaId || null, todas: cfg.questoes,
            situacao: cfg.situacao || 'todas', tipo: cfg.tipo || 'todos', pos: 0,
            simulado: cfg.simulado || null, titulo: cfg.titulo, rotulo: cfg.rotulo
        };
        aplicarFiltros();
        if (cfg.irPara) {
            var i = sessao.lista.map(function (q) { return q.n; }).indexOf(cfg.irPara);
            if (i >= 0) { sessao.pos = i; }
        }
        $('q-modo').textContent = cfg.rotulo;
        $('q-tema').textContent = cfg.titulo;
        $('q-filtros').hidden = !!cfg.simulado;
        $('q-final').hidden = true;
        mostrarQuestao();
    }

    function mostrarQuestao() {
        var s = sessao;
        var vazio = !s.lista.length;
        $('cartao-questao').hidden = vazio;
        $('q-vazio').hidden = !vazio;
        $('q-final').hidden = true;
        if (vazio) {
            $('q-contador').textContent = 'Nenhuma questão';
            $('q-barra').style.width = '0';
            $('vazio-titulo').textContent = s.situacao === 'erradas' ? 'Nenhuma questão errada' : 'Tudo resolvido por aqui';
            $('vazio-texto').textContent = s.situacao === 'erradas'
                ? 'Você não tem questões erradas neste filtro. Continue praticando!'
                : s.situacao === 'pendentes' ? 'Você já resolveu todas as questões deste filtro. Use "Que errei" para revisar.' : 'Não há questões com esse filtro.';
            return;
        }
        if (s.pos >= s.lista.length) { s.pos = s.lista.length - 1; }
        if (s.pos < 0) { s.pos = 0; }
        var q = s.lista[s.pos];
        var t = temaDaQuestao(q.n);

        $('q-contador').textContent = 'Questão ' + fmt(s.pos + 1) + ' de ' + fmt(s.lista.length);
        $('q-barra').style.width = ((s.pos + 1) / s.lista.length * 100) + '%';
        $('ir-numero').max = s.lista.length;
        $('ir-numero').placeholder = String(s.pos + 1);

        $('q-numero').textContent = 'Questão ' + fmt(q.n);
        $('q-badge').textContent = q.ce ? 'Certo ou Errado' : 'Múltipla escolha';
        $('q-badge').className = 'qz-tipo' + (q.ce ? ' ce' : '');
        $('q-assunto').textContent = s.modo === 'tema' ? '' : (t ? t.nome : '');
        $('q-fonte').hidden = !q.f;
        $('q-fonte').textContent = q.f ? '(' + q.f + ')' : '';
        renderTexto($('q-enunciado'), q.t);
        $('q-instrucao').textContent = q.ce ? 'Julgue o item como Certo ou Errado.' : 'Marque a alternativa correta.';

        var caixa = $('q-opcoes');
        caixa.textContent = '';
        caixa.className = 'qz-opcoes' + (q.ce ? ' qz-opcoes--ce' : '');
        letras(q).forEach(function (L, i) {
            var b = el('button', 'qz-opcao');
            b.type = 'button';
            b.setAttribute('role', 'radio');
            b.setAttribute('aria-checked', 'false');
            b.dataset.letra = L;
            b.appendChild(el('span', 'qz-letra', L));
            var tx = el('span', 'qz-opcao-texto');
            renderTexto(tx, textoOpcao(q, i));
            b.appendChild(tx);
            b.addEventListener('click', function () { marcar(L); });
            caixa.appendChild(b);
        });

        marcada = null;
        respondida = false;
        $('q-resultado').hidden = true;
        $('btn-responder').hidden = false;
        $('btn-responder').disabled = true;
        $('btn-refazer').hidden = true;
        $('btn-anterior').disabled = s.pos === 0;
        $('btn-proxima').textContent = s.simulado && s.pos === s.lista.length - 1 ? 'Ver resultado ›' : 'Próxima ›';
        $('btn-proxima').disabled = !s.simulado && s.pos === s.lista.length - 1;

        // Já respondida antes: mostra o resultado direto (pode refazer)
        var r = s.simulado ? s.simulado.respostas[q.n] : respostas[q.n];
        if (r) { marcada = r.m; corrigir(q, false); }

        if (s.modo === 'tema') { guardarUltimo(s.temaId, q.n); }
    }

    function marcar(L) {
        if (respondida) { return; }
        marcada = L;
        document.querySelectorAll('#q-opcoes .qz-opcao').forEach(function (b) {
            var sim = b.dataset.letra === L;
            b.classList.toggle('marcada', sim);
            b.setAttribute('aria-checked', sim ? 'true' : 'false');
        });
        $('btn-responder').disabled = false;
    }

    function corrigir(q, gravar) {
        respondida = true;
        var acertou = marcada === q.g;
        if (gravar) {
            var reg = { m: marcada, a: acertou ? 1 : 0, t: tipoDe(q), d: Date.now() };
            respostas[q.n] = reg;
            salvarRespostas();
            if (sessao.simulado) { sessao.simulado.respostas[q.n] = reg; }
        }
        document.querySelectorAll('#q-opcoes .qz-opcao').forEach(function (b) {
            var L = b.dataset.letra;
            b.disabled = true;
            b.classList.toggle('marcada', L === marcada);
            b.setAttribute('aria-checked', L === marcada ? 'true' : 'false');
            if (L === q.g) { b.classList.add('correta'); }
            if (L === marcada && !acertou) { b.classList.add('errada'); }
        });
        var nomeGab = q.ce ? (q.g === 'C' ? 'Certo' : 'Errado') : q.g;
        var ver = $('q-veredito');
        ver.className = 'qz-veredito ' + (acertou ? 'ok' : 'erro');
        ver.textContent = acertou
            ? 'Resposta certa! Gabarito: ' + nomeGab + '.'
            : 'Resposta errada. Você marcou ' + (q.ce ? (marcada === 'C' ? 'Certo' : 'Errado') : marcada) + ', e o gabarito é ' + nomeGab + '.';
        renderTexto($('q-explicacao'), q.e);
        $('q-resultado').hidden = false;
        $('btn-responder').hidden = true;
        $('btn-refazer').hidden = false;
    }

    function responder() {
        if (!sessao || respondida || !marcada) { return; }
        corrigir(sessao.lista[sessao.pos], true);
        $('q-resultado').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function refazer() {
        var q = sessao.lista[sessao.pos];
        if (sessao.simulado) { delete sessao.simulado.respostas[q.n]; }
        respondida = false;
        marcada = null;
        document.querySelectorAll('#q-opcoes .qz-opcao').forEach(function (b) {
            b.disabled = false;
            b.classList.remove('marcada', 'correta', 'errada');
            b.setAttribute('aria-checked', 'false');
        });
        $('q-resultado').hidden = true;
        $('btn-responder').hidden = false;
        $('btn-responder').disabled = true;
        $('btn-refazer').hidden = true;
    }

    function ir(delta) {
        if (!sessao || !sessao.lista.length) { return; }
        var novo = sessao.pos + delta;
        if (sessao.simulado && novo >= sessao.lista.length) { mostrarFinal(); return; }
        if (novo < 0 || novo >= sessao.lista.length) { return; }
        sessao.pos = novo;
        mostrarQuestao();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function mostrarFinal() {
        var sim = sessao.simulado;
        var total = sessao.lista.length;
        var feitas = 0, certas = 0;
        sessao.lista.forEach(function (q) {
            var r = sim.respostas[q.n];
            if (r) { feitas++; if (r.a) { certas++; } }
        });
        $('cartao-questao').hidden = true;
        $('q-final').hidden = false;
        $('final-nota').textContent = certas + ' de ' + total;
        $('final-texto').textContent = 'Você acertou ' + pct(certas, total) + '% das questões' +
            (feitas < total ? ' (' + (total - feitas) + ' ficaram sem resposta).' : '.');
        $('q-contador').textContent = 'Resultado do simulado';
        $('q-barra').style.width = '100%';
    }

    // ---------------- simulado ----------------
    function abrirModalSimulado() {
        var caixa = $('sim-temas');
        if (!caixa.childElementCount) {
            indice.temas.forEach(function (t) {
                var l = el('label', 'qz-check');
                var c = el('input');
                c.type = 'checkbox';
                c.value = t.id;
                c.checked = true;
                l.appendChild(c);
                l.appendChild(document.createTextNode(' ' + t.nome + ' (' + fmt(t.total) + ')'));
                caixa.appendChild(l);
            });
        }
        $('sim-erro').textContent = '';
        $('modal-simulado').hidden = false;
        $('sim-qtd').focus();
    }
    function fecharModal() { $('modal-simulado').hidden = true; }

    var pedidoSimulado = null;
    function gerarSimulado(e) {
        e.preventDefault();
        var ids = Array.prototype.map.call(document.querySelectorAll('#sim-temas input:checked'), function (c) { return Number(c.value); });
        if (!ids.length) { $('sim-erro').textContent = 'Marque pelo menos um assunto.'; return; }
        pedidoSimulado = {
            ids: ids,
            qtd: Number($('sim-qtd').value),
            tipo: $('sim-tipo').value,
            ineditas: $('sim-ineditas').checked
        };
        fecharModal();
        if (location.hash === '#simulado') { rota(); } else { location.hash = '#simulado'; }
    }

    function montarSimulado(p) {
        return carregarVarios(p.ids).then(function (todas) {
            var pool = todas.filter(function (q) {
                if (p.tipo !== 'todos' && tipoDe(q) !== p.tipo) { return false; }
                if (p.ineditas && respostas[q.n]) { return false; }
                return true;
            });
            return embaralhar(pool).slice(0, p.qtd);
        });
    }

    // ---------------- rotas ----------------
    function mostrarTela(qual) {
        $('tela-inicio').hidden = qual !== 'inicio';
        $('tela-questao').hidden = qual !== 'questao';
    }

    function carregandoQuestao(titulo, rotulo) {
        mostrarTela('questao');
        $('q-modo').textContent = rotulo;
        $('q-tema').textContent = titulo;
        $('cartao-questao').hidden = true;
        $('q-vazio').hidden = true;
        $('q-final').hidden = true;
        $('q-contador').textContent = 'Carregando questões...';
    }

    function falha() {
        $('cartao-questao').hidden = true;
        $('q-vazio').hidden = false;
        $('vazio-titulo').textContent = 'Não foi possível carregar as questões';
        $('vazio-texto').textContent = 'Confira sua internet e tente de novo.';
    }

    function rota() {
        var h = (location.hash || '#inicio').slice(1).split('/');
        if (h[0] === 'tema' && temaPorId(Number(h[1]))) {
            var t = temaPorId(Number(h[1]));
            var tipo = h[2] === 'me' || h[2] === 'ce' ? h[2] : 'todos';
            carregandoQuestao(t.nome, 'Assunto ' + t.id + ' de ' + indice.temas.length);
            carregarTema(t.id).then(function (qs) {
                var u = ultimo();
                var irPara = u && u.tema === t.id ? u.n : null;
                if (!irPara) {
                    // começa pela primeira não resolvida
                    var pend = qs.filter(function (q) { return !respostas[q.n] && (tipo === 'todos' || tipoDe(q) === tipo); })[0];
                    irPara = pend ? pend.n : null;
                }
                abrirSessao({ modo: 'tema', temaId: t.id, questoes: qs, tipo: tipo, irPara: irPara, titulo: t.nome, rotulo: 'Assunto ' + t.id + ' de ' + indice.temas.length });
            }).catch(falha);
            return;
        }
        if (h[0] === 'praticar') {
            carregandoQuestao('Questões de todos os assuntos', 'Pratique');
            carregarVarios(indice.temas.map(function (t) { return t.id; })).then(function (todas) {
                abrirSessao({ modo: 'praticar', questoes: embaralhar(todas.slice()), situacao: 'pendentes', titulo: 'Questões de todos os assuntos', rotulo: 'Pratique · ordem aleatória' });
            }).catch(falha);
            return;
        }
        if (h[0] === 'simulado') {
            if (!pedidoSimulado) { location.hash = '#inicio'; return; }
            var p = pedidoSimulado;
            carregandoQuestao('Simulado personalizado', 'Revise');
            montarSimulado(p).then(function (qs) {
                abrirSessao({
                    modo: 'simulado', questoes: qs, titulo: 'Simulado personalizado · ' + qs.length + ' questões', rotulo: 'Revise',
                    simulado: { respostas: {} }
                });
                if (!qs.length) {
                    $('vazio-titulo').textContent = 'Nenhuma questão encontrada';
                    $('vazio-texto').textContent = 'Não há questões com essas opções. Tente outros assuntos ou desmarque "só as que ainda não resolvi".';
                }
            }).catch(falha);
            return;
        }
        sessao = null;
        mostrarTela('inicio');
        desenharInicio();
    }

    // ---------------- eventos ----------------
    function ligarEventos() {
        $('btn-responder').addEventListener('click', responder);
        $('btn-refazer').addEventListener('click', refazer);
        $('btn-proxima').addEventListener('click', function () { ir(1); });
        $('btn-anterior').addEventListener('click', function () { ir(-1); });
        $('final-rever').addEventListener('click', function () { sessao.pos = 0; mostrarQuestao(); });

        document.querySelectorAll('[data-situacao]').forEach(function (b) {
            b.addEventListener('click', function () {
                sessao.situacao = b.getAttribute('data-situacao');
                aplicarFiltros();
                sessao.pos = 0;
                mostrarQuestao();
            });
        });
        $('q-tipo').addEventListener('change', function () {
            sessao.tipo = this.value;
            aplicarFiltros();
            sessao.pos = 0;
            mostrarQuestao();
        });
        $('form-ir').addEventListener('submit', function (e) {
            e.preventDefault();
            var v = parseInt($('ir-numero').value, 10);
            if (sessao && v >= 1 && v <= sessao.lista.length) {
                sessao.pos = v - 1;
                mostrarQuestao();
            }
            $('ir-numero').value = '';
        });
        $('filtro-tipo').addEventListener('change', function () {
            filtroTipoInicio = this.value;
            desenharInicio();
        });

        $('abrir-simulado').addEventListener('click', abrirModalSimulado);
        $('sim-cancelar').addEventListener('click', fecharModal);
        $('modal-simulado').addEventListener('click', function (e) { if (e.target === this) { fecharModal(); } });
        $('form-simulado').addEventListener('submit', gerarSimulado);
        $('sim-todos').addEventListener('click', function () { document.querySelectorAll('#sim-temas input').forEach(function (c) { c.checked = true; }); });
        $('sim-nenhum').addEventListener('click', function () { document.querySelectorAll('#sim-temas input').forEach(function (c) { c.checked = false; }); });

        document.addEventListener('keydown', function (e) {
            if (!$('modal-simulado').hidden) { if (e.key === 'Escape') { fecharModal(); } return; }
            if (!sessao || $('cartao-questao').hidden) { return; }
            var tag = (e.target.tagName || '').toLowerCase();
            if (tag === 'input' || tag === 'select' || tag === 'textarea' || e.ctrlKey || e.metaKey || e.altKey) { return; }
            var q = sessao.lista[sessao.pos];
            var k = e.key.toUpperCase();
            if (letras(q).indexOf(k) >= 0) { marcar(k); e.preventDefault(); return; }
            if (e.key === 'Enter' && tag !== 'a' && !(tag === 'button' && !e.target.closest('.qz-acoes, .qz-opcoes'))) {
                if (!respondida && marcada) { responder(); } else if (respondida) { ir(1); }
                e.preventDefault();
            } else if (e.key === 'ArrowRight') { ir(1); } else if (e.key === 'ArrowLeft') { ir(-1); }
        });

        window.addEventListener('hashchange', rota);
    }

    function iniciar(usuario) {
        uid = usuario ? usuario.uid : 'anonimo';
        carregarRespostas();
        carregarIndice().then(function () {
            rota();
        }).catch(function () {
            $('lista-temas').innerHTML = '';
            $('lista-temas').appendChild(el('li', 'qz-carregando', 'Não foi possível carregar as questões. Atualize a página.'));
        });
    }

    ligarEventos();
    var comecou = false;
    if (window.firebase && firebase.apps && firebase.apps.length) {
        firebase.auth().onAuthStateChanged(function (u) {
            if (!u) { window.location.href = './login'; return; }
            if (comecou) { return; }
            comecou = true;
            iniciar(u);
        });
    } else {
        iniciar(null);
    }
})();

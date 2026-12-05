/*
 * certificados-comum.js
 * Regras dos certificados, usadas pela página das aulas, por "Meus certificados",
 * pelo "Editar cadastro" e pela página de validação.
 *
 * Banco:
 *   /modulos/{id}                 = { nome, ordem, criadoEm, aulas: { aulaId: true } }  (o professor monta no painel)
 *   /certificados/{codigo}        = registro público de validação (lido pelo QR code)
 *       { uid, tipo: 'curso'|'modulo', moduloId?, titulo, nome, cpf (mascarado),
 *         segundos, conclusao, emitidoEm, aulas: { aulaId: { titulo, ordem } } }
 *   /certificadosAluno/{uid}/{chave} = codigo   (chave = 'curso' ou o id do módulo)
 *
 * Um certificado é gerado sozinho quando o aluno conclui todas as aulas de um módulo
 * (ou todas as aulas do curso) e já tem nome, sobrenome e CPF no cadastro.
 */
(function () {
    'use strict';

    var NOME_CURSO = 'Mentoria Completa de Informática';
    var ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho',
        'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

    function novoCodigo() {
        var bytes = new Uint8Array(12);
        (window.crypto || window.msCrypto).getRandomValues(bytes);
        var s = '';
        for (var i = 0; i < bytes.length; i++) { s += ALFABETO[bytes[i] % ALFABETO.length]; }
        return s;
    }

    function soNumeros(v) { return String(v || '').replace(/\D/g, ''); }

    function formatarCpf(v) {
        var n = soNumeros(v);
        return n.length === 11 ? n.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : String(v || '');
    }

    // Na validação pública o CPF aparece parcial (LGPD): ***.456.789-**
    function mascararCpf(v) {
        var n = soNumeros(v);
        return n.length === 11 ? '***.' + n.slice(3, 6) + '.' + n.slice(6, 9) + '-**' : '';
    }

    function cpfValido(v) {
        var n = soNumeros(v);
        if (n.length !== 11 || /^(\d)\1{10}$/.test(n)) { return false; }
        for (var t = 9; t < 11; t++) {
            var soma = 0;
            for (var i = 0; i < t; i++) { soma += Number(n[i]) * (t + 1 - i); }
            if (((soma * 10) % 11) % 10 !== Number(n[t])) { return false; }
        }
        return true;
    }

    // Carga horária: soma das durações (segundos), em horas inteiras (mínimo 1)
    function textoHoras(segundos) {
        var horas = Math.max(1, Math.round((Number(segundos) || 0) / 3600));
        return horas + (horas === 1 ? ' hora' : ' horas');
    }

    function dataPorExtenso(ms) {
        var d = new Date(ms);
        return d.getDate() + ' de ' + MESES[d.getMonth()] + ' de ' + d.getFullYear();
    }

    function nomeCompleto(aluno) {
        return ((aluno && aluno.nome || '') + ' ' + (aluno && aluno.sobrenome || '')).trim();
    }

    function cadastroCompleto(aluno) {
        return !!(aluno && aluno.nome && aluno.sobrenome && cpfValido(aluno.cpf));
    }

    function linkValidacao(codigo) {
        return window.location.origin + '/validar?c=' + encodeURIComponent(codigo);
    }

    // Lê tudo o que é preciso para saber quais certificados o aluno já pode ter
    function carregar(db, uid) {
        return Promise.all([
            db.ref('aulas').orderByChild('ordem').once('value'),
            db.ref('modulos').once('value').catch(function () { return null; }),
            db.ref('progresso/' + uid).once('value'),
            db.ref('alunos/' + uid).once('value'),
            db.ref('certificadosAluno/' + uid).once('value').catch(function () { return null; })
        ]).then(function (r) {
            var aulas = [];
            r[0].forEach(function (f) {
                var a = f.val();
                if (a && !a.oculta && a.url && a.titulo) {
                    aulas.push({ id: f.key, titulo: a.titulo, ordem: Number(a.ordem) || 0, duracao: Number(a.duracao) || 0 });
                }
            });
            var modulos = [];
            if (r[1]) {
                r[1].forEach(function (f) {
                    var m = f.val() || {};
                    modulos.push({ id: f.key, nome: m.nome || 'Módulo', ordem: Number(m.ordem) || 0, aulas: m.aulas || {} });
                });
            }
            modulos.sort(function (a, b) { return a.ordem - b.ordem; });
            return {
                uid: uid,
                aulas: aulas,
                modulos: modulos,
                progresso: r[2].val() || {},
                aluno: r[3].val() || {},
                meus: (r[4] && r[4].val()) || {}
            };
        });
    }

    // Lista curso + módulos, com o andamento de cada um
    function situacao(estado) {
        function item(chave, tipo, titulo, aulas, moduloId) {
            var feitas = aulas.filter(function (a) { return estado.progresso[a.id]; }).length;
            return {
                chave: chave, tipo: tipo, titulo: titulo, moduloId: moduloId || null, aulas: aulas,
                feitas: feitas, total: aulas.length, completo: aulas.length > 0 && feitas === aulas.length,
                codigo: estado.meus[chave] || null
            };
        }
        var lista = estado.modulos.map(function (m) {
            var aulasModulo = estado.aulas.filter(function (a) { return m.aulas[a.id]; });
            return item(m.id, 'modulo', m.nome, aulasModulo, m.id);
        });
        lista.push(item('curso', 'curso', NOME_CURSO, estado.aulas));
        return lista;
    }

    function montarRegistro(estado, it) {
        var segundos = 0, conclusao = 0, aulas = {};
        it.aulas.forEach(function (a, i) {
            segundos += a.duracao;
            conclusao = Math.max(conclusao, Number(estado.progresso[a.id]) || 0);
            aulas[a.id] = { titulo: a.titulo.slice(0, 200), ordem: i };
        });
        var reg = {
            uid: estado.uid,
            tipo: it.tipo,
            titulo: it.titulo.slice(0, 150),
            nome: nomeCompleto(estado.aluno).slice(0, 200),
            cpf: mascararCpf(estado.aluno.cpf),
            segundos: segundos,
            conclusao: conclusao || Date.now(),
            emitidoEm: firebase.database.ServerValue.TIMESTAMP,
            aulas: aulas
        };
        if (it.moduloId) { reg.moduloId = it.moduloId; }
        return reg;
    }

    // Gera os certificados que faltam. Resolve com { estado, itens, novos: [item], faltaCadastro }
    function sincronizar(db, uid) {
        return carregar(db, uid).then(function (estado) {
            var itens = situacao(estado);
            var pendentes = itens.filter(function (it) { return it.completo && !it.codigo; });
            var faltaCadastro = pendentes.length > 0 && !cadastroCompleto(estado.aluno);
            if (!pendentes.length || faltaCadastro) {
                return { estado: estado, itens: itens, novos: [], faltaCadastro: faltaCadastro };
            }
            var novos = [];
            return pendentes.reduce(function (cadeia, it) {
                return cadeia.then(function () {
                    var codigo = novoCodigo();
                    return db.ref('certificados/' + codigo).set(montarRegistro(estado, it))
                        .then(function () { return db.ref('certificadosAluno/' + uid + '/' + it.chave).set(codigo); })
                        .then(function () {
                            it.codigo = codigo;
                            estado.meus[it.chave] = codigo;
                            novos.push(it);
                            if (it.tipo === 'curso' && !estado.aluno.certificadoEm) {
                                return db.ref('alunos/' + uid + '/certificadoEm').set(firebase.database.ServerValue.TIMESTAMP).catch(function () {});
                            }
                        })
                        .catch(function (erro) { console.warn('Certificado não gerado:', it.titulo, erro && erro.message); });
                });
            }, Promise.resolve()).then(function () {
                return { estado: estado, itens: itens, novos: novos, faltaCadastro: false };
            });
        });
    }

    // Depois de editar o cadastro, atualiza nome e CPF dos certificados já emitidos
    function atualizarDadosEmitidos(db, uid, aluno) {
        return db.ref('certificadosAluno/' + uid).once('value').then(function (snap) {
            var upd = {};
            snap.forEach(function (f) {
                upd['certificados/' + f.val() + '/nome'] = nomeCompleto(aluno).slice(0, 200);
                upd['certificados/' + f.val() + '/cpf'] = mascararCpf(aluno.cpf);
            });
            return Object.keys(upd).length ? db.ref().update(upd) : null;
        });
    }

    // Desenha o QR code (SVG) dentro do elemento
    function desenharQr(elemento, texto) {
        if (!elemento || !window.qrcode) { return; }
        var qr = window.qrcode(0, 'M');
        qr.addData(texto);
        qr.make();
        elemento.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    }

    window.Certificados = {
        NOME_CURSO: NOME_CURSO,
        novoCodigo: novoCodigo,
        formatarCpf: formatarCpf,
        mascararCpf: mascararCpf,
        cpfValido: cpfValido,
        textoHoras: textoHoras,
        dataPorExtenso: dataPorExtenso,
        nomeCompleto: nomeCompleto,
        cadastroCompleto: cadastroCompleto,
        linkValidacao: linkValidacao,
        carregar: carregar,
        situacao: situacao,
        sincronizar: sincronizar,
        atualizarDadosEmitidos: atualizarDadosEmitidos,
        desenharQr: desenharQr
    };
})();

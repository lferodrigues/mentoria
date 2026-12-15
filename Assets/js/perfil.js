/*
 * perfil.js - "Editar cadastro" do aluno.
 * Salva em /alunos/{uid}: nome, sobrenome, cpf, nascimento, telefone, email e foto.
 * A foto é reduzida para 256x256 (JPEG) e guardada no próprio banco, sem precisar do Storage.
 * Depois de salvar, atualiza nome e CPF dos certificados já emitidos e gera os que estavam
 * esperando o cadastro ficar completo.
 */
(function () {
    'use strict';

    var $ = function (id) { return document.getElementById(id); };
    var C = window.Certificados;
    var db = firebase.database();
    var usuario = null;
    var foto = '';          // data URL atual
    var fotoMudou = false;
    var turma = null;       // { turma, perfil } quando o aluno é de uma turma

    function iniciais(n) {
        var p = String(n || '').trim().split(/\s+/).filter(Boolean);
        return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
    }

    function mostrarFoto() {
        var caixa = $('foto-previa');
        caixa.textContent = '';
        if (foto) {
            var img = document.createElement('img');
            img.src = foto;
            img.alt = 'Sua foto de perfil';
            caixa.appendChild(img);
        } else {
            caixa.textContent = iniciais($('p-nome').value + ' ' + $('p-sobrenome').value);
        }
        $('foto-remover').hidden = !foto;
    }

    // Máscaras simples
    $('p-cpf').addEventListener('input', function () {
        var n = this.value.replace(/\D/g, '').slice(0, 11);
        this.value = n.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
    });
    $('p-telefone').addEventListener('input', function () {
        var n = this.value.replace(/\D/g, '').slice(0, 11);
        this.value = n.length > 10 ? n.replace(/(\d{2})(\d{5})(\d{0,4})/, '($1) $2-$3')
            : n.replace(/(\d{2})(\d{0,4})(\d{0,4})/, function (m, a, b, c) { return '(' + a + ') ' + b + (c ? '-' + c : ''); });
    });
    ['p-nome', 'p-sobrenome'].forEach(function (id) { $(id).addEventListener('input', function () { if (!foto) { mostrarFoto(); } }); });

    // Reduz e recorta a imagem escolhida
    $('foto-arquivo').addEventListener('change', function () {
        var arq = this.files && this.files[0];
        this.value = '';
        if (!arq) { return; }
        if (!/^image\//.test(arq.type)) { $('erro-perfil').textContent = 'Escolha um arquivo de imagem.'; return; }
        var leitor = new FileReader();
        leitor.onload = function () {
            var img = new Image();
            img.onload = function () {
                var lado = Math.min(img.width, img.height);
                var canvas = document.createElement('canvas');
                canvas.width = canvas.height = 256;
                var ctx = canvas.getContext('2d');
                ctx.fillStyle = '#fff';
                ctx.fillRect(0, 0, 256, 256);
                ctx.drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, 256, 256);
                foto = canvas.toDataURL('image/jpeg', 0.82);
                fotoMudou = true;
                $('erro-perfil').textContent = '';
                $('ok-perfil').textContent = 'Foto pronta. Clique em "Salvar alterações".';
                mostrarFoto();
            };
            img.onerror = function () { $('erro-perfil').textContent = 'Não foi possível ler esta imagem.'; };
            img.src = leitor.result;
        };
        leitor.readAsDataURL(arq);
    });
    $('foto-remover').addEventListener('click', function () {
        foto = '';
        fotoMudou = true;
        $('ok-perfil').textContent = 'Foto removida. Clique em "Salvar alterações".';
        mostrarFoto();
    });

    firebase.auth().onAuthStateChanged(function (u) {
        if (!u) { window.location.href = './login'; return; }
        usuario = u;
        $('p-email').value = u.email || '';
        db.ref('alunos/' + u.uid).once('value').then(function (s) {
            var a = s.val() || {};
            $('p-nome').value = a.nome || (u.displayName || '').split(' ')[0] || '';
            $('p-sobrenome').value = a.sobrenome || (u.displayName || '').split(' ').slice(1).join(' ');
            $('p-cpf').value = a.cpf || '';
            $('p-nascimento').value = a.nascimento || '';
            $('p-telefone').value = a.telefone || '';
            foto = a.foto || '';
            turma = a.turma && a.perfil ? { turma: a.turma, perfil: a.perfil } : null;
            mostrarFoto();
            $('salvar-perfil').disabled = false;
        }).catch(function () { $('erro-perfil').textContent = 'Não foi possível carregar seus dados. Recarregue a página.'; });
    });

    $('form-perfil').addEventListener('submit', function (e) {
        e.preventDefault();
        if (!usuario) { return; }
        $('erro-perfil').textContent = '';
        $('ok-perfil').textContent = '';
        var cpf = $('p-cpf').value;
        if (!C.cpfValido(cpf)) { $('erro-perfil').textContent = 'CPF inválido. Confira os números.'; $('p-cpf').focus(); return; }
        var dados = {
            nome: $('p-nome').value.trim(),
            sobrenome: $('p-sobrenome').value.trim(),
            cpf: C.formatarCpf(cpf),
            nascimento: $('p-nascimento').value || '',
            telefone: $('p-telefone').value.trim(),
            email: usuario.email || ''
        };
        if (!dados.nome || !dados.sobrenome) { $('erro-perfil').textContent = 'Preencha nome e sobrenome.'; return; }
        if (fotoMudou) { dados.foto = foto || null; }
        var botao = $('salvar-perfil');
        botao.disabled = true;
        var mudouFoto = fotoMudou;
        db.ref('alunos/' + usuario.uid).update(dados)
            .then(function () { return atualizarPerfilTurma(dados.nome + ' ' + dados.sobrenome, mudouFoto); })
            .then(function () { fotoMudou = false; return C.atualizarDadosEmitidos(db, usuario.uid, dados); })
            .then(function () { return C.sincronizar(db, usuario.uid); })
            .then(function (r) {
                $('ok-perfil').textContent = r && r.novos.length
                    ? 'Dados salvos! Seu certificado foi gerado. Veja em Certificados.'
                    : 'Dados salvos!';
            })
            .catch(function (erro) {
                console.warn(erro && erro.message);
                $('erro-perfil').textContent = 'Não foi possível salvar. Tente de novo.';
            })
            .then(function () { botao.disabled = false; });
    });

    // Aluno de turma: atualiza nome e foto na tela "Quem está estudando?"
    function atualizarPerfilTurma(nomeCompleto, mudouFoto) {
        if (!turma || !window.Turma) { return Promise.resolve(); }
        var ref = db.ref('turmas/' + turma.turma + '/perfis/' + turma.perfil);
        var miniatura = mudouFoto ? window.Turma.miniatura(foto) : Promise.resolve(null);
        return miniatura.then(function (mini) {
            var dados = { nome: nomeCompleto.trim() };
            if (mudouFoto) { dados.foto = mini || null; }
            return ref.update(dados);
        }).catch(function (e) { console.warn('Perfil da turma:', e && e.message); });
    }

    $('trocar-senha').addEventListener('click', function () {
        if (!usuario || !usuario.email) { return; }
        var b = this;
        b.disabled = true;
        firebase.auth().sendPasswordResetEmail(usuario.email)
            .then(function () { $('ok-senha').textContent = 'Link enviado para ' + usuario.email + '.'; })
            .catch(function () { $('ok-senha').textContent = 'Não foi possível enviar agora. Tente mais tarde.'; })
            .then(function () { b.disabled = false; });
    });
})();

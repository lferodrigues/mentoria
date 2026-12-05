// Configuração Firebase
const firebaseConfig = {
    apiKey: "AIzaSyD6cDbgaewZY6l4s67EwR9c94PciUyXr9M",
    authDomain: "cursos-online-b4f4a.firebaseapp.com",
    // Endereço do Realtime Database (confira no console do Firebase > Realtime Database)
    databaseURL: "https://cursos-online-b4f4a-default-rtdb.firebaseio.com",
    projectId: "cursos-online-b4f4a",
    storageBucket: "cursos-online-b4f4a.firebasestorage.app",
    messagingSenderId: "53776103857",
    appId: "1:53776103857:web:cdefee8a70cc91ed21e590"
  };

firebase.initializeApp(firebaseConfig);

// Único e-mail com acesso ao painel do administrador (/admin).
// Se trocar aqui, troque também no database.rules.json.
var ADMIN_EMAIL = "contato@feliperodrigues.net";

// Chave do site do Cloudflare Turnstile ("Não sou robô"). É pública: pode ficar aqui.
// Vazia = login sem a verificação (útil enquanto não estiver configurado).
var TURNSTILE_SITE_KEY = "0x4AAAAAAGhD0afTPr2VNIm8";

// Endereço da API (pasta /api, publicada na Vercel). Vazio = mesmo site.
// Se o domínio estiver no GitHub Pages, coloque aqui o endereço da Vercel, ex.: "https://mentoria.vercel.app".
var API_BASE = "";

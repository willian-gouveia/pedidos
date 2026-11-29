// js/core/ui.js - Toast (5s, topo central), Relógio, Tema Dark/Light, Breadcrumbs e Utilitários
export function showToast(message, type = 'info') {
  try {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `
      <span>${escapeHtml(message)}</span>
      <button class="toast-close" aria-label="Fechar">&times;</button>
    `;

    const closeBtn = toast.querySelector('.toast-close');
    const removeToast = () => {
      if (toast.parentElement) {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(-15px)';
        toast.style.transition = 'all 0.25s ease';
        setTimeout(() => toast.remove(), 250);
      }
    };

    closeBtn.addEventListener('click', removeToast);
    container.appendChild(toast);
    setTimeout(removeToast, 5000);
  } catch (err) {
    console.error('Erro ao exibir toast:', err);
  }
}

export function initTheme() {
  try {
    const savedTheme = localStorage.getItem('vcard_theme') || 'dark';
    document.documentElement.setAttribute('data-theme', savedTheme);
    updateThemeButtons(savedTheme);

    document.querySelectorAll('[data-toggle-theme]').forEach(btn => {
      btn.addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme') || 'dark';
        const next = current === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        localStorage.setItem('vcard_theme', next);
        updateThemeButtons(next);
      });
    });
  } catch (err) {
    console.error('Erro ao inicializar tema:', err);
  }
}

function updateThemeButtons(theme) {
  document.querySelectorAll('[data-toggle-theme]').forEach(btn => {
    btn.textContent = theme === 'dark' ? '☀️ Light' : '🌙 Dark';
  });
}

export function initClock() {
  const update = () => {
    try {
      const now = new Date();
      const formatted = now.toLocaleString('pt-BR', {
        weekday: 'short',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
      document.querySelectorAll('[data-live-clock]').forEach(el => {
        el.textContent = formatted;
      });
    } catch (err) {
      console.error('Erro no relógio:', err);
    }
  };
  update();
  setInterval(update, 1000);
}

export function renderBreadcrumbs(containerId, items) {
  try {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.innerHTML = items.map((item, idx) => {
      const isLast = idx === items.length - 1;
      if (isLast || !item.href) {
        return `<span>${escapeHtml(item.label)}</span>`;
      }
      return `<a href="${item.href}">${escapeHtml(item.label)}</a><span class="sep">›</span>`;
    }).join(' ');
  } catch (err) {
    console.error('Erro ao renderizar breadcrumbs:', err);
  }
}

export function formatBRL(val) {
  const num = Number(val) || 0;
  return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function generateUUID(prefix = 'ID') {
  const rnd = Math.random().toString(36).substring(2, 7).toUpperCase();
  const ts = Date.now().toString(36).toUpperCase();
  return `${prefix}-${ts}-${rnd}`;
}

export async function sha256(text) {
  try {
    const encoder = new TextEncoder();
    const data = encoder.encode(text);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  } catch (err) {
    // Fallback determinístico caso crypto.subtle não esteja disponível em contexto inseguro
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
      hash = ((hash << 5) - hash) + text.charCodeAt(i);
      hash |= 0;
    }
    return 'fallback_' + Math.abs(hash).toString(16);
  }
}

export function renderQRCode(element, payloadObj, size = 64) {
  try {
    if (!element) return;
    element.innerHTML = '';
    const text = typeof payloadObj === 'string' ? payloadObj : JSON.stringify(payloadObj);
    if (typeof window.QRCode !== 'undefined') {
      new window.QRCode(element, {
        text,
        width: size,
        height: size,
        colorDark: '#000000',
        colorLight: '#ffffff',
        correctLevel: window.QRCode.CorrectLevel.M
      });
    } else {
      element.innerHTML = `<span style="font-size:9px;color:#000;font-family:monospace;">${escapeHtml(text)}</span>`;
    }
  } catch (err) {
    console.error('Erro ao gerar QR Code:', err);
  }
}

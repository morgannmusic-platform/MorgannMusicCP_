import { auth } from "/assets/js/firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js";
import { api } from "/assets/js/api.js";

let currentPath = [];
let itemsList = [];
let searchQuery = '';
let currentPage = 1;
const itemsPerPage = 10;
let editingFolderId = null;
let editingFileId = null;
let selectedColor = '#3b82f6';
let currentUserUid = null;
let viewingFileId = null;

function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

function normalizePlanName(value) {
    return String(value || "starter").trim().toLowerCase();
}

function hasDriveAccess(planName) {
    const normalized = normalizePlanName(planName);
    return ["pro", "future legende", "future légende", "future-legende"].includes(normalized);
}

function parsePath(pathValue) {
    if (!pathValue) return [];
    if (Array.isArray(pathValue)) return pathValue;
    if (typeof pathValue === 'string') {
        try {
            const parsed = JSON.parse(pathValue);
            if (Array.isArray(parsed)) return parsed;
        } catch (e) { }
        return pathValue.split('/').filter(Boolean);
    }
    return [];
}

function getWorkerFileUrl(value) {
    if (!value) return '#';
    const raw = String(value).trim();
    if (!raw) return '#';
    if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
    if (raw.startsWith('/')) return `https://api.worker.mm-cp.uk${raw}`;
    return `https://api.worker.mm-cp.uk/api/files/${encodeURIComponent(raw)}`;
}

function isFolderItem(item) {
    if (!item) return false;
    const type = String(item.type || '').toLowerCase();
    if (type === 'folder' || type === 'dossier') return true;
    if (type === 'file' || type === 'fichier') return false;
    const hasFileUrl = Boolean(item.file_url || item.url);
    const hasFileExtension = Boolean(item.ext) || (typeof item.name === 'string' && item.name.includes('.'));
    const hasSize = typeof item.size === 'string' && item.size.trim() !== '';
    return !hasFileUrl && !hasFileExtension && !hasSize;
}

function isFileItem(item) {
    if (!item) return false;
    const type = String(item.type || '').toLowerCase();
    if (type === 'file' || type === 'fichier') return true;
    if (type === 'folder' || type === 'dossier') return false;
    const hasFileUrl = Boolean(item.file_url || item.url);
    const hasFileExtension = Boolean(item.ext) || (typeof item.name === 'string' && item.name.includes('.'));
    const hasSize = typeof item.size === 'string' && item.size.trim() !== '';
    return hasFileUrl || hasFileExtension || hasSize;
}

function openModal(modalId) {
    document.getElementById(modalId).classList.add('active');
}

window.closeModal = function (modalId) {
    document.getElementById(modalId).classList.remove('active');
};

// Confirmation + toasts (même fonctionnement que la page Sorties)
let actionAConfirmer = null;

function ouvrirModal(titre, description, callback, labelConfirmer = 'Confirmer') {
    document.getElementById('modal-title').innerText = titre;
    document.getElementById('modal-desc').innerText = description;
    document.getElementById('modal-confirm-btn').innerText = labelConfirmer;
    actionAConfirmer = callback;
    document.getElementById('confirm-modal').classList.add('active');
}

window.fermerModal = function () {
    document.getElementById('confirm-modal').classList.remove('active');
    actionAConfirmer = null;
};

document.getElementById('modal-confirm-btn').onclick = async function () {
    const action = actionAConfirmer;
    fermerModal();
    if (action) await action();
};

function afficherToast(message) {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = 'toast popup-content';
    toast.innerText = message;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
}

// Clic en dehors d'une modale ou touche Échap = fermeture
document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', (e) => {
        if (e.target !== overlay) return;
        if (overlay.id === 'confirm-modal') fermerModal();
        else closeModal(overlay.id);
    });
});

document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    fermerModal();
    closeModal('modal-file-info');
    closeModal('modal-folder-form');
});

function buildRowKey(item, index) {
    const source = String(item.source || '').toLowerCase();
    const kind = source === 'user_drive_files' ? 'file' : (source === 'user_drive_folders' ? 'folder' : (isFileItem(item) ? 'file' : 'folder'));
    const dbId = item.id !== undefined && item.id !== null ? String(item.id) : `generated-${index}-${Date.now()}`;
    return `${kind}:${dbId}`;
}

async function chargerDrive() {
    if (!currentUserUid) return;

    document.getElementById('finder-tbody').innerHTML = Array.from({ length: 5 }, () => `
                <tr class="skeleton-row" style="cursor:default;">
                    <td><div class="skeleton-loading" style="height:18px;width:60%;"></div></td>
                    <td><div class="skeleton-loading" style="height:18px;width:50%;"></div></td>
                    <td><div class="skeleton-loading" style="height:18px;width:40%;"></div></td>
                    <td><div class="skeleton-loading" style="height:18px;width:50%;"></div></td>
                    <td></td>
                </tr>`).join('');

    try {
        const res = await api.get(`/api/users/${currentUserUid}/drive`);
        const rawList = Array.isArray(res) ? res : (res && res.items ? res.items : []);

        itemsList = rawList.map((item, index) => {
            const source = String(item.source || '').toLowerCase();
            const isFile = source === 'user_drive_files' || isFileItem(item);
            const normalizedType = source === 'user_drive_folders' || (!isFile && isFolderItem(item)) ? 'folder' : 'file';
            const rowKey = buildRowKey(item, index);

            return {
                id: item.id !== undefined && item.id !== null ? String(item.id) : `generated-${index}-${Date.now()}`,
                rowKey,
                name: item.name || 'Sans nom',
                type: normalizedType,
                source: source === 'user_drive_files' ? 'user_drive_files' : (source === 'user_drive_folders' ? 'user_drive_folders' : (isFile ? 'user_drive_files' : 'user_drive_folders')),
                color: item.color || '#3b82f6',
                ext: item.ext || (normalizedType === 'folder' ? '' : (item.name ? item.name.split('.').pop() : '')),
                size: item.size || '-',
                file_url: getWorkerFileUrl(item.file_url || item.url || ''),
                path: parsePath(item.path || item.folder_path),
                date: item.date || (item.created_at ? item.created_at.split('T')[0] : '-')
            };
        });
    } catch (e) {
        console.error('Erreur chargement drive:', e);
        itemsList = [];
    }

    renderFinder();
}

function renderFinder() {
    const tbody = document.getElementById('finder-tbody');
    const breadcrumb = document.getElementById('breadcrumb');

    let filteredItems = [];

    if (searchQuery.trim() !== '') {
        const q = searchQuery.toLowerCase();
        filteredItems = itemsList.filter(item => item.name && item.name.toLowerCase().includes(q));
        breadcrumb.innerHTML = `<span class="breadcrumb-item">Recherche : "${escapeHtml(searchQuery)}"</span>`;
    } else {
        const currentPathString = JSON.stringify(currentPath);
        filteredItems = itemsList.filter(item => {
            const itemPathString = JSON.stringify(item.path || []);
            return itemPathString === currentPathString;
        });

        let breadcrumbHtml = '<span class="breadcrumb-item" data-crumb="-1" onclick="navigateTo(-1)">Root</span>';
        currentPath.forEach((folder, idx) => {
            breadcrumbHtml += ` / <span class="breadcrumb-item" data-crumb="${idx + 1}" onclick="navigateTo(${idx + 1})">${escapeHtml(folder)}</span>`;
        });
        breadcrumb.innerHTML = breadcrumbHtml;
    }

    const totalItems = filteredItems.length;
    const totalPages = Math.ceil(totalItems / itemsPerPage) || 1;
    if (currentPage > totalPages) currentPage = totalPages;
    if (currentPage < 1) currentPage = 1;

    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    const paginatedItems = filteredItems.slice(startIndex, endIndex);

    if (paginatedItems.length === 0) {
        tbody.innerHTML = `<tr style="cursor:default;"><td colspan="5" style="text-align:center; color:var(--p, rgba(255, 255, 255, 0.65)); padding:40px;">Aucun élément trouvé</td></tr>`;
    } else {
        tbody.innerHTML = paginatedItems.map(item => {
            let icon = '<img src="/assets/img/icon/image-1.svg" alt="" style="width:22px;height:22px">';
            let iconBg = 'rgba(0,0,0,0.05)';
            const ext = (item.ext || '').toLowerCase();
            if (item.type === 'folder') {
                icon = '<img src="/assets/img/icon/Label-Folder-Tag--Streamline-Flex.svg" alt="" style="width:22px;height:22px">';
                iconBg = item.color || '#3b82f6';
            } else if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) {
                icon = '<img src="/assets/img/icon/Pictures-Folder-Memories--Streamline-Flex.svg" alt="" style="width:22px;height:22px">';
            } else if (['mp3', 'wav', 'flac', 'm4a'].includes(ext)) {
                icon = '<img src="/assets/img/icon/Music-Note-Circle--Streamline-Flex.svg" alt="" style="width:22px;height:22px">';
            } else if (['zip', 'rar', 'tar', 'gz'].includes(ext)) {
                icon = '<img src="/assets/img/icon/Floppy-Disk--Streamline-Flex.svg" alt="" style="width:22px;height:22px">';
            } else if (ext === 'pdf') {
                icon = '<img src="/assets/img/icon/Hand-Held-Tablet-Writing--Streamline-Flex.svg" alt="" style="width:22px;height:22px">';
            }

            return `
                        <tr class="finder-row" data-row-key="${escapeHtml(item.rowKey)}" data-type="${item.type}" draggable="true">
                            <td>
                                <div class="item-name-cell">
                                    <span class="item-icon" style="background: ${item.type === 'folder' ? iconBg : 'var(--icon-bg)'};">${icon}</span>
                                    ${escapeHtml(item.name)}
                                </div>
                            </td>
                            <td>${item.type === 'folder' ? 'Dossier' : 'Fichier ' + escapeHtml((item.ext || '').toUpperCase())}</td>
                            <td>${escapeHtml(item.size || '-')}</td>
                            <td>${escapeHtml(item.date || '-')}</td>
                            <td style="text-align:right;">
                                <div class="item-actions">
                                    <button class="action-icon-btn edit" data-action="edit" data-row-key="${escapeHtml(item.rowKey)}" title="Renommer"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>
                                    <button class="action-icon-btn delete" data-action="delete" data-row-key="${escapeHtml(item.rowKey)}" title="Supprimer"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg></button>
                                </div>
                            </td>
                        </tr>
                    `;
        }).join('');
    }

    const startDisplay = totalItems > 0 ? startIndex + 1 : 0;
    const endDisplay = Math.min(endIndex, totalItems);
    document.getElementById('pagination-info').innerText = `Affichage ${startDisplay}-${endDisplay} sur ${totalItems} éléments`;

    const paginationButtons = document.getElementById('pagination-buttons');
    let buttonsHtml = `<button class="page-btn" onclick="changePage(${currentPage - 1})" ${currentPage === 1 ? 'disabled' : ''}>◀</button>`;
    for (let i = 1; i <= totalPages; i++) {
        buttonsHtml += `<button class="page-btn ${i === currentPage ? 'active' : ''}" onclick="changePage(${i})">${i}</button>`;
    }
    buttonsHtml += `<button class="page-btn" onclick="changePage(${currentPage + 1})" ${currentPage === totalPages || totalPages === 0 ? 'disabled' : ''}>▶</button>`;
    paginationButtons.innerHTML = buttonsHtml;
}

window.changePage = function (page) {
    currentPage = page;
    renderFinder();
};

window.navigateTo = function (targetIndex) {
    searchQuery = '';
    document.getElementById('search-input').value = '';
    if (targetIndex === -1) {
        currentPath = [];
    } else {
        currentPath = currentPath.slice(0, targetIndex);
    }
    currentPage = 1;
    renderFinder();
};

function openFileModal(item) {
    viewingFileId = item.id;
    const fileUrl = getWorkerFileUrl(item.file_url || item.url || '#');
    const safeUrl = escapeHtml(fileUrl);
    document.getElementById('modal-file-body').innerHTML = `
                <div class="modal-info-row"><span class="modal-info-label">Nom du fichier</span><span class="modal-info-value">${escapeHtml(item.name)}</span></div>
                <div class="modal-info-row"><span class="modal-info-label">Type / Format</span><span class="modal-info-value">${escapeHtml((item.ext || '').toUpperCase())}</span></div>
                <div class="modal-info-row"><span class="modal-info-label">Taille</span><span class="modal-info-value">${escapeHtml(item.size || '-')}</span></div>
                <div class="modal-info-row"><span class="modal-info-label">Date d'import</span><span class="modal-info-value">${escapeHtml(item.date || '-')}</span></div>
                <div class="modal-info-row"><span class="modal-info-label">Lien direct</span><span class="modal-info-value"><a href="${safeUrl}" target="_blank" rel="noopener noreferrer" style="color:#3b82f6;">${safeUrl}</a></span></div>
            `;

    document.getElementById('btn-download-direct').onclick = async () => {
        try {
            const response = await fetch(fileUrl);
            if (!response.ok) throw new Error('HTTP ' + response.status);
            const blob = await response.blob();
            const blobUrl = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.style.display = 'none';
            a.href = blobUrl;
            a.download = item.name;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => window.URL.revokeObjectURL(blobUrl), 10000);
        } catch (e) {
            window.open(fileUrl, '_blank');
        }
    };

    document.getElementById('btn-rename-file').onclick = () => {
        closeModal('modal-file-info');
        window.openEditItem(item.rowKey);
    };
    openModal('modal-file-info');
}

window.handleRowClick = function (event, rowKey) {
    const item = itemsList.find(i => i.rowKey === rowKey);
    if (!item) return;
    if (event) {
        event.preventDefault();
        event.stopPropagation();
    }

    if (item.type === 'folder') {
        if (searchQuery) {
            currentPath = [...(item.path || []), item.name];
            searchQuery = '';
            document.getElementById('search-input').value = '';
        } else {
            currentPath = [...currentPath, item.name];
        }
        currentPage = 1;
        renderFinder();
        return;
    }

    openFileModal(item);
};

const finderTableBody = document.getElementById('finder-tbody');
if (finderTableBody) {
    finderTableBody.addEventListener('click', (event) => {
        const actionButton = event.target.closest('[data-action]');
        if (actionButton) {
            const action = actionButton.getAttribute('data-action');
            const rowKey = actionButton.getAttribute('data-row-key');
            if (action === 'edit') {
                event.stopPropagation();
                openEditItem(rowKey);
                return;
            }
            if (action === 'delete') {
                event.stopPropagation();
                deleteItem(rowKey);
                return;
            }
        }

        const row = event.target.closest('.finder-row');
        if (row && row.dataset.rowKey) {
            const rowKey = row.dataset.rowKey;
            window.handleRowClick(event, rowKey);
        }
    });
}

window.openEditItem = function (rowKey) {
    const item = itemsList.find(i => i.rowKey === rowKey);
    if (!item) return;

    if (item.type === 'folder') {
        editingFolderId = item.id;
        editingFileId = null;
        document.getElementById('folder-modal-title').innerText = 'Modifier le dossier';
        document.getElementById('folder-input-label').innerText = 'Nom du dossier';
        document.getElementById('folder-name-input').value = item.name;
        document.getElementById('color-picker-group').style.display = 'flex';
        selectedColor = item.color || '#3b82f6';
        updateColorPickerUI();
    } else {
        editingFileId = item.id;
        editingFolderId = null;
        document.getElementById('folder-modal-title').innerText = 'Renommer le fichier';
        document.getElementById('folder-input-label').innerText = 'Nouveau nom du fichier';
        document.getElementById('folder-name-input').value = item.name;
        document.getElementById('color-picker-group').style.display = 'none';
    }
    openModal('modal-folder-form');
};

function updateColorPickerUI() {
    document.querySelectorAll('.color-dot').forEach(dot => {
        dot.classList.toggle('selected', dot.getAttribute('data-color') === selectedColor);
    });
}

document.querySelectorAll('.color-dot').forEach(dot => {
    dot.addEventListener('click', () => {
        selectedColor = dot.getAttribute('data-color');
        updateColorPickerUI();
    });
});

window.deleteItem = function (rowKey) {
    const item = itemsList.find(i => i.rowKey === rowKey);
    if (!item) return;

    const isFolder = item.type === 'folder';
    ouvrirModal(
        isFolder ? 'Supprimer le dossier' : 'Supprimer le fichier',
        isFolder
            ? `Supprimer « ${item.name} » et tout son contenu ? Cette action est définitive.`
            : `Supprimer « ${item.name} » ? Cette action est définitive.`,
        async () => {
            try {
                const res = await api.delete(`/api/users/${currentUserUid}/drive/${item.id}?type=${item.type}`);
                if (res && res.success) {
                    afficherToast(isFolder ? 'Dossier supprimé.' : 'Fichier supprimé.');
                    await chargerDrive();
                } else {
                    afficherToast('Erreur lors de la suppression.');
                }
            } catch (e) {
                console.error('Erreur suppression drive:', e);
                afficherToast('Erreur lors de la suppression : ' + e.message);
            }
        },
        'Supprimer'
    );
};

document.getElementById('btn-create-folder').addEventListener('click', () => {
    editingFolderId = null;
    editingFileId = null;
    document.getElementById('folder-modal-title').innerText = 'Créer un dossier';
    document.getElementById('folder-input-label').innerText = 'Nom du dossier';
    document.getElementById('folder-name-input').value = '';
    document.getElementById('color-picker-group').style.display = 'flex';
    selectedColor = '#3b82f6';
    updateColorPickerUI();
    openModal('modal-folder-form');
});

document.getElementById('btn-save-folder').addEventListener('click', async () => {
    const name = document.getElementById('folder-name-input').value.trim();
    if (!name) {
        afficherToast('Veuillez entrer un nom valide.');
        return;
    }
    if (name.includes('/')) {
        afficherToast('Le nom ne peut pas contenir le caractère « / ».');
        return;
    }

    try {
        if (editingFolderId) {
            await api.patch(`/api/users/${currentUserUid}/drive/${editingFolderId}?type=folder`, { name, color: selectedColor });
        } else if (editingFileId) {
            await api.patch(`/api/users/${currentUserUid}/drive/${editingFileId}?type=file`, { name });
        } else {
            await api.post(`/api/users/${currentUserUid}/drive/folder`, {
                name,
                color: selectedColor,
                path: currentPath.join('/')
            });
        }

        const wasEditing = Boolean(editingFolderId || editingFileId);
        closeModal('modal-folder-form');
        afficherToast(wasEditing ? 'Modifications enregistrées.' : 'Dossier créé.');
        await chargerDrive();
    } catch (e) {
        console.error('Erreur enregistrement drive:', e);
        afficherToast('Erreur lors de l’enregistrement : ' + e.message);
    }
});

document.getElementById('folder-name-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') document.getElementById('btn-save-folder').click();
});

document.getElementById('btn-upload-file').addEventListener('click', () => {
    document.getElementById('file-input-hidden').click();
});

async function uploadFiles(files, destPath) {
    if (!files.length || !currentUserUid) return;
    const info = document.getElementById('pagination-info');
    let done = 0;
    const failed = [];

    for (const file of files) {
        info.innerText = `Import ${done + 1}/${files.length} : ${file.name}…`;
        try {
            const formData = new FormData();
            formData.append('file', file);
            formData.append('folderPath', destPath.join('/'));
            await api.post(`/api/users/${currentUserUid}/drive/upload`, formData);
        } catch (e) {
            console.error('Erreur upload drive:', file.name, e);
            failed.push(file.name);
        }
        done++;
    }

    await chargerDrive();
    if (failed.length) {
        afficherToast('Erreur lors de l’import de : ' + failed.join(', '));
    } else {
        afficherToast(files.length > 1 ? `${files.length} fichiers importés.` : 'Fichier importé.');
    }
}

document.getElementById('file-input-hidden').addEventListener('change', async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    await uploadFiles(files, [...currentPath]);
});

// ===== Glisser-déposer =====
let draggedRowKey = null;

function hasFiles(e) {
    return Array.from(e.dataTransfer?.types || []).includes('Files');
}

function clearDropHighlights() {
    document.querySelectorAll('.drop-target').forEach(el => el.classList.remove('drop-target'));
    document.querySelector('.finder-box')?.classList.remove('drop-active');
}

// Destination d'un dépôt : ligne dossier, élément du fil d'Ariane, ou dossier courant
function resolveDropDestination(target) {
    const crumb = target.closest('[data-crumb]');
    if (crumb) {
        const idx = parseInt(crumb.dataset.crumb, 10);
        return { el: crumb, path: idx === -1 ? [] : currentPath.slice(0, idx) };
    }
    const row = target.closest('.finder-row[data-type="folder"]');
    if (row) {
        const folder = itemsList.find(i => i.rowKey === row.dataset.rowKey);
        if (folder) return { el: row, path: [...(folder.path || []), folder.name], folder };
    }
    return { el: null, path: [...currentPath] };
}

function canMoveTo(dragged, destPath) {
    if (!dragged) return false;
    const from = dragged.path || [];
    if (JSON.stringify(from) === JSON.stringify(destPath)) return false;
    if (dragged.type === 'folder') {
        const full = [...from, dragged.name];
        if (destPath.length >= full.length && full.every((p, i) => destPath[i] === p)) return false;
    }
    return true;
}

async function moveItem(item, destPath) {
    try {
        await api.patch(`/api/users/${currentUserUid}/drive/${item.id}?type=${item.type}`, { path: destPath.join('/') });
        afficherToast(`« ${item.name} » déplacé.`);
        await chargerDrive();
    } catch (e) {
        console.error('Erreur déplacement drive:', e);
        afficherToast('Impossible de déplacer cet élément (un dossier du même nom existe peut-être déjà à destination).');
    }
}

const finderBox = document.querySelector('.finder-box');

finderBox.addEventListener('dragstart', (e) => {
    const row = e.target.closest('.finder-row');
    if (!row) return;
    draggedRowKey = row.dataset.rowKey;
    row.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', draggedRowKey);
});

finderBox.addEventListener('dragend', () => {
    draggedRowKey = null;
    document.querySelectorAll('.dragging').forEach(el => el.classList.remove('dragging'));
    clearDropHighlights();
});

finderBox.addEventListener('dragover', (e) => {
    const importing = hasFiles(e);
    if (!importing && !draggedRowKey) return;
    e.preventDefault();
    clearDropHighlights();

    const dest = resolveDropDestination(e.target);
    if (importing) {
        e.dataTransfer.dropEffect = 'copy';
        (dest.el || finderBox).classList.add(dest.el ? 'drop-target' : 'drop-active');
        return;
    }

    const dragged = itemsList.find(i => i.rowKey === draggedRowKey);
    const allowed = dest.el && dragged && dragged.rowKey !== dest.folder?.rowKey && canMoveTo(dragged, dest.path);
    e.dataTransfer.dropEffect = allowed ? 'move' : 'none';
    if (allowed) dest.el.classList.add('drop-target');
});

finderBox.addEventListener('dragleave', (e) => {
    if (!finderBox.contains(e.relatedTarget)) clearDropHighlights();
});

finderBox.addEventListener('drop', async (e) => {
    const importing = hasFiles(e);
    if (!importing && !draggedRowKey) return;
    e.preventDefault();
    e.stopPropagation();

    const dest = resolveDropDestination(e.target);
    clearDropHighlights();

    if (importing) {
        const files = Array.from(e.dataTransfer.files || []);
        await uploadFiles(files, dest.path);
        return;
    }

    const dragged = itemsList.find(i => i.rowKey === draggedRowKey);
    draggedRowKey = null;
    if (!dest.el || !dragged || dragged.rowKey === dest.folder?.rowKey) return;
    if (!canMoveTo(dragged, dest.path)) return;
    await moveItem(dragged, dest.path);
});

// Évite que le navigateur ouvre le fichier si on le dépose à côté de la zone
window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
window.addEventListener('drop', (e) => { if (hasFiles(e)) e.preventDefault(); });

document.getElementById('search-input').addEventListener('input', (e) => {
    searchQuery = e.target.value;
    currentPage = 1;
    renderFinder();
});

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        window.location.href = '/login.html';
        return;
    }

    try {
        const profile = await api.get(`/api/users/${user.uid}`);
        const planName = profile?.planName || profile?.plan_name || "starter";
        if (!hasDriveAccess(planName)) {
            afficherToast("Le Drive est réservé aux abonnés Pro et Future Légende.");
            setTimeout(() => { window.location.href = '/portail/index.html'; }, 2000);
            return;
        }
    } catch (error) {
        console.error('Erreur vérification drive:', error);
        window.location.href = '/portail/index.html';
        return;
    }

    currentUserUid = user.uid;
    await chargerDrive();
});

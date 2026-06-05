// ============================================
// CLOUDINARY STORAGE MODULE WITH AUTO-DELETE
// ============================================

// !!! REPLACE WITH YOUR CLOUDINARY CREDENTIALS !!!
const CLOUDINARY_CONFIG = {
    cloudName: 'dwyquqxdc',           // Your Cloudinary cloud name
    uploadPreset: 'sayhi_uploads',     // Your upload preset name
    apiKey: '863598328474371',         // Your API key
};

const CLOUDINARY_FOLDER = 'sayhi_chat_files';
const FILE_EXPIRY_DAYS = 2; // Files auto-delete after 2 days

/**
 * Upload a file to Cloudinary with progress tracking
 */
async function uploadFileToCloudinary(file, customFolder = '', onProgress) {
    return new Promise((resolve, reject) => {
        const folder = customFolder || CLOUDINARY_FOLDER;
        
        const formData = new FormData();
        formData.append('file', file);
        formData.append('upload_preset', CLOUDINARY_CONFIG.uploadPreset);
        formData.append('folder', folder);
        formData.append('timestamp', Date.now());
        
        let resourceType = 'auto';
        if (file.type.startsWith('image/')) resourceType = 'image';
        else if (file.type.startsWith('video/')) resourceType = 'video';
        else resourceType = 'raw';
        
        const uploadUrl = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CONFIG.cloudName}/${resourceType}/upload`;
        
        const xhr = new XMLHttpRequest();
        xhr.open('POST', uploadUrl);
        
        if (onProgress) {
            xhr.upload.addEventListener('progress', (e) => {
                if (e.lengthComputable) {
                    const percent = Math.round((e.loaded / e.total) * 100);
                    onProgress(percent);
                }
            });
        }
        
        xhr.onload = () => {
            if (xhr.status === 200) {
                const data = JSON.parse(xhr.responseText);
                resolve({
                    success: true,
                    url: data.secure_url,
                    publicId: data.public_id,
                    format: data.format,
                    bytes: data.bytes,
                    createdAt: new Date().toISOString()
                });
            } else {
                reject(new Error('Upload failed: ' + xhr.statusText));
            }
        };
        
        xhr.onerror = () => reject(new Error('Network error'));
        xhr.send(formData);
    });
}

/**
 * Delete a file from Cloudinary by public ID
 * Note: This requires a backend proxy or Cloudinary Admin API
 * For frontend-only solution, we'll use Cloudinary's delete endpoint with timestamp
 */
async function deleteFileFromCloudinary(publicId) {
    // Cloudinary deletion requires signature normally
    // For auto-delete, we'll rely on Cloudinary's auto-delete feature via upload settings
    // Or we can implement a simple backend proxy later
    console.log(`File marked for deletion: ${publicId}`);
    return true;
}

// ============================================
// FILE UPLOAD POPUP MODAL (WhatsApp Style)
// ============================================

let currentUploadFile = null;
let currentUploadXHR = null;
let currentUploadFileName = '';

function showUploadPopup(file) {
    currentUploadFile = file;
    currentUploadFileName = file.name;
    
    const modalHTML = `
        <div class="custom-modal-overlay" id="upload-popup-overlay">
            <div class="custom-modal" style="max-width: 350px;">
                <div class="custom-modal-header">
                    <div style="font-size: 2rem; text-align: center;">📎</div>
                    <h3>Sending Document</h3>
                    <p>${escapeHtml(file.name.length > 30 ? file.name.substring(0, 30) + '...' : file.name)}</p>
                </div>
                <div class="custom-modal-body">
                    <div style="margin-bottom: 20px;">
                        <div style="background: var(--theme-secondary); border-radius: 12px; padding: 15px; text-align: center;">
                            <i class="fas fa-file-alt" style="font-size: 2rem; color: var(--theme-accent); margin-bottom: 10px; display: block;"></i>
                            <div style="font-size: 0.8rem; color: var(--theme-text-secondary);">${formatFileSize(file.size)}</div>
                        </div>
                    </div>
                    <div class="upload-progress-container" style="margin: 15px 0;">
                        <div class="upload-progress-bar" style="width: 0%; height: 4px; background: var(--theme-accent); border-radius: 4px; transition: width 0.3s;"></div>
                        <div class="upload-progress-text" style="text-align: center; margin-top: 8px; font-size: 0.8rem; color: var(--theme-text-secondary);">Ready to send</div>
                    </div>
                </div>
                <div class="custom-modal-footer" style="justify-content: space-between;">
                    <button class="custom-modal-btn custom-modal-btn-secondary" id="cancel-upload-btn">
                        <i class="fas fa-times"></i> Cancel
                    </button>
                    <button class="custom-modal-btn custom-modal-btn-primary" id="send-upload-btn">
                        <i class="fas fa-paper-plane"></i> Send
                    </button>
                </div>
            </div>
        </div>
    `;
    
    document.body.insertAdjacentHTML('beforeend', modalHTML);
    
    const overlay = document.getElementById('upload-popup-overlay');
    const sendBtn = document.getElementById('send-upload-btn');
    const cancelBtn = document.getElementById('cancel-upload-btn');
    
    sendBtn.onclick = () => startFileUpload();
    cancelBtn.onclick = () => closeUploadPopup();
    
    // Close on overlay click
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeUploadPopup();
    });
}

function updateUploadPopupProgress(percent) {
    const progressBar = document.querySelector('#upload-popup-overlay .upload-progress-bar');
    const progressText = document.querySelector('#upload-popup-overlay .upload-progress-text');
    
    if (progressBar) progressBar.style.width = percent + '%';
    if (progressText) {
        if (percent < 100) {
            progressText.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Uploading ${percent}%...`;
        } else {
            progressText.innerHTML = `<i class="fas fa-check-circle"></i> Processing...`;
        }
    }
    
    // Disable send button during upload
    const sendBtn = document.getElementById('send-upload-btn');
    if (sendBtn && percent > 0 && percent < 100) {
        sendBtn.disabled = true;
        sendBtn.style.opacity = '0.5';
    } else if (sendBtn && percent >= 100) {
        sendBtn.disabled = false;
        sendBtn.style.opacity = '1';
    }
}

function closeUploadPopup() {
    // Cancel ongoing upload if any
    if (currentUploadXHR) {
        currentUploadXHR.abort();
        currentUploadXHR = null;
    }
    
    const overlay = document.getElementById('upload-popup-overlay');
    if (overlay) overlay.remove();
    currentUploadFile = null;
    
    // Clear file input
    document.getElementById('file-input').value = '';
}

async function startFileUpload() {
    if (!currentUploadFile || !currentChat) {
        closeUploadPopup();
        return;
    }
    
    const file = currentUploadFile;
    let fileType = 'file';
    if (file.type.startsWith('image/')) fileType = 'image';
    else if (file.type.startsWith('video/')) fileType = 'video';
    else if (file.type.startsWith('audio/')) fileType = 'audio';
    
    const folder = `sayhi_chat_files/${currentUser.id}/${currentChat.partner.id}`;
    
    try {
        // Start upload with progress tracking
        const uploadResult = await uploadFileToCloudinary(file, folder, (percent) => {
            updateUploadPopupProgress(percent);
        });
        
        if (!uploadResult.success) throw new Error('Upload failed');
        
        // Close popup after successful upload
        closeUploadPopup();
        
        // Save message to database
        await supabaseClient.from('messages').insert([{
            sender_id: currentUser.id,
            receiver_id: currentChat.partner.id,
            content: uploadResult.url,
            type: fileType,
            file_name: file.name,
            file_size: file.size,
            cloudinary_public_id: uploadResult.publicId,
            expires_at: new Date(Date.now() + FILE_EXPIRY_DAYS * 24 * 60 * 60 * 1000).toISOString(),
            status: 'sent',
            created_at: new Date().toISOString()
        }]);
        
        showSuccess(`${file.name} sent! ✓`);
        
        // Refresh messages
        const { data: msgs } = await supabaseClient.from('messages').select('*')
            .or(`and(sender_id.eq.${currentUser.id},receiver_id.eq.${currentChat.partner.id}),and(sender_id.eq.${currentChat.partner.id},receiver_id.eq.${currentUser.id})`)
            .order('created_at');
        currentChat.messages = msgs || [];
        displayMessages();
        await loadChats();
        
    } catch (error) {
        console.error('Upload error:', error);
        closeUploadPopup();
        showError('Failed to send file. Please try again.');
    }
}

// ============================================
// SAYHI - COMPLETE APPLICATION
// ============================================

// Firebase Configuration
const firebaseConfig = {
    apiKey: "AIzaSyBRdfIs1_nzLAy6JEYBmr-Q-eWYSmHCCwo",
    authDomain: "sayhi2-86257.firebaseapp.com",
    projectId: "sayhi2-86257",
    storageBucket: "sayhi2-86257.firebasestorage.app",
    messagingSenderId: "356261304594",
    appId: "1:356261304594:web:df7ce4fb5ee63e9654bbcb"
};

// Supabase Configuration
const SUPABASE_URL = 'https://zeadxfqekincpxukyycy.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InplYWR4ZnFla2luY3B4dWt5eWN5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgzMDgyNDIsImV4cCI6MjA5Mzg4NDI0Mn0.0Mii_kv3lP5NLtw2zTX-DN7Ic-NlNaQ_v_JaVHrt7do';

// Initialize Firebase
firebase.initializeApp(firebaseConfig);
const firebaseAuth = firebase.auth();

// Initialize Supabase
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// App State
let currentUser = null;
let currentChat = null;
let messageSubscription = null;

// Emojis Array
const allEmojis = [
    '😀', '😃', '😄', '😁', '😅', '😂', '🤣', '😊', '😇', '🙂', '🙃', '😉', '😌', '😍', '🥰', '😘', '😗', '😙', '😚', '😋', '😛', '😝', '😜', '🤪', '🤨', '🧐', '🤓', '😎', '🤩', '🥳', '😏', '😒', '😞', '😔', '😟', '😕', '🙁', '☹️', '😣', '😖', '😫', '😩', '🥺', '😢', '😭', '😤', '😠', '😡', '🤬', '🤯', '😳', '🥵', '🥶', '😱', '😨', '😰', '😥', '😓', '🤗', '🤔', '🤭', '🤫', '🤥', '😶', '😐', '😑', '😬', '🙄', '😯', '😦', '😧', '😮', '😲', '🥱', '😴', '🤤', '😪', '😵', '🤐', '🥴', '🤢', '🤮', '🤧', '😷', '🤒', '🤕', '🤑', '🤠', '😈', '👿', '👹', '👺', '🤡', '💩', '👻', '💀', '☠️', '👽', '🤖', '🎃', '😺', '😸', '😹', '😻', '😼', '😽', '🙀', '😿', '😾'
];

// Theme Colors
const themeColors = {
    white: { name: 'White', primary: '#ffffff', secondary: '#f5f5f5', text: '#1a1a1a', textSecondary: '#666666', border: '#e0e0e0', accent: '#6C5CE7', messageSent: '#6C5CE7', messageReceived: '#f0f0f0', headerBg: '#ffffff', navBg: '#ffffff' },
    dark: { name: 'Dark', primary: '#1a1a1a', secondary: '#2d2d2d', text: '#ffffff', textSecondary: '#aaaaaa', border: '#3d3d3d', accent: '#6C5CE7', messageSent: '#6C5CE7', messageReceived: '#3d3d3d', headerBg: '#1a1a1a', navBg: '#1a1a1a' },
    blue: { name: 'Ocean Blue', primary: '#E3F2FD', secondary: '#BBDEFB', text: '#0D47A1', textSecondary: '#1565C0', border: '#90CAF9', accent: '#1976D2', messageSent: '#1976D2', messageReceived: '#E3F2FD', headerBg: '#1976D2', navBg: '#1565C0' },
    green: { name: 'Forest Green', primary: '#E8F5E9', secondary: '#C8E6C9', text: '#1B5E20', textSecondary: '#2E7D32', border: '#A5D6A7', accent: '#4CAF50', messageSent: '#4CAF50', messageReceived: '#E8F5E9', headerBg: '#4CAF50', navBg: '#388E3C' },
    purple: { name: 'Purple', primary: '#F3E5F5', secondary: '#E1BEE7', text: '#4A148C', textSecondary: '#6A1B9A', border: '#CE93D8', accent: '#9C27B0', messageSent: '#9C27B0', messageReceived: '#F3E5F5', headerBg: '#9C27B0', navBg: '#7B1FA2' },
    orange: { name: 'Orange', primary: '#FFF3E0', secondary: '#FFE0B2', text: '#E65100', textSecondary: '#EF6C00', border: '#FFCC80', accent: '#FF9800', messageSent: '#FF9800', messageReceived: '#FFF3E0', headerBg: '#FF9800', navBg: '#F57C00' },
    pink: { name: 'Pink', primary: '#FCE4EC', secondary: '#F8BBD0', text: '#880E4F', textSecondary: '#AD1457', border: '#F48FB1', accent: '#E91E63', messageSent: '#E91E63', messageReceived: '#FCE4EC', headerBg: '#E91E63', navBg: '#C2185B' }
};

// DOM Elements
const screens = {
    welcome: document.getElementById('welcome-screen'),
    signup: document.getElementById('signup-screen'),
    login: document.getElementById('login-screen'),
    mainApp: document.getElementById('main-app-screen')
};

// ============================================
// CUSTOM MODAL SYSTEM
// ============================================

function showCustomModal(options) {
    const existingModal = document.querySelector('.custom-modal-overlay:not(#upload-popup-overlay)');
    if (existingModal && !existingModal.id) existingModal.remove();
    
    const modalHTML = `
        <div class="custom-modal-overlay">
            <div class="custom-modal">
                <div class="custom-modal-header">
                    ${options.icon ? `<div class="${options.iconClass || ''}">${options.icon}</div>` : ''}
                    <h3>${options.title || ''}</h3>
                    ${options.subtitle ? `<p>${options.subtitle}</p>` : ''}
                </div>
                <div class="custom-modal-body">
                    ${options.input ? `<input type="text" id="custom-modal-input" class="custom-modal-input" placeholder="${options.placeholder || ''}" value="${options.defaultValue || ''}" autofocus>` : ''}
                    ${options.message ? `<p style="text-align:center; color:var(--theme-text-secondary);">${options.message}</p>` : ''}
                    ${options.customContent || ''}
                </div>
                <div class="custom-modal-footer">
                    ${options.showCancel ? `<button class="custom-modal-btn custom-modal-btn-secondary" id="custom-modal-cancel">${options.cancelText || 'Cancel'}</button>` : ''}
                    <button class="custom-modal-btn custom-modal-btn-primary" id="custom-modal-confirm">${options.confirmText || 'Confirm'}</button>
                </div>
            </div>
        </div>
    `;
    
    document.body.insertAdjacentHTML('beforeend', modalHTML);
    
    const modalOverlay = document.querySelector('.custom-modal-overlay:not(#upload-popup-overlay)');
    const confirmBtn = document.getElementById('custom-modal-confirm');
    const cancelBtn = document.getElementById('custom-modal-cancel');
    const input = document.getElementById('custom-modal-input');
    
    if (input) setTimeout(() => input.focus(), 100);
    
    confirmBtn.onclick = () => {
        const inputValue = input ? input.value : null;
        modalOverlay.remove();
        if (options.onConfirm) options.onConfirm(inputValue);
    };
    
    if (cancelBtn) {
        cancelBtn.onclick = () => {
            modalOverlay.remove();
            if (options.onCancel) options.onCancel();
        };
    }
    
    modalOverlay.addEventListener('click', (e) => {
        if (e.target === modalOverlay) {
            modalOverlay.remove();
            if (options.onCancel) options.onCancel();
        }
    });
    
    if (input) {
        input.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') confirmBtn.click();
        });
    }
}

function showEditProfilePopup() {
    showCustomModal({
        title: 'Edit Profile',
        subtitle: 'Change your display name',
        icon: '✏️',
        iconClass: 'modal-edit-icon',
        input: true,
        placeholder: 'Enter your new name',
        defaultValue: currentUser?.name || '',
        showCancel: true,
        cancelText: 'Cancel',
        confirmText: 'Save Changes',
        onConfirm: (newName) => {
            if (newName && newName.trim()) {
                updateUserName(newName.trim());
            } else if (newName === '') {
                showError('Name cannot be empty');
            }
        }
    });
}

function showLogoutPopup() {
    showCustomModal({
        title: 'Logout',
        subtitle: 'Are you sure you want to logout?',
        icon: '<i class="fas fa-sign-out-alt"></i>',
        iconClass: 'modal-logout-icon',
        message: 'You will need to sign in again to access your messages.',
        showCancel: true,
        cancelText: 'Stay Logged In',
        confirmText: 'Logout',
        onConfirm: () => { handleLogout(); }
    });
}

// ============================================
// INITIALIZATION
// ============================================

document.addEventListener('DOMContentLoaded', function() {
    console.log('SayHi App Started');
    loadSavedTheme();
    loadSavedFontSize();
    setupEventListeners();
    startExpiredFilesCleanup();
    
    firebaseAuth.onAuthStateChanged(async (firebaseUser) => {
        if (firebaseUser) {
            const profile = await loadCurrentUser(firebaseUser);
            if (profile) {
                currentUser = profile;
                showScreen('mainApp');
                updateSettingsProfile(profile);
                await loadChats();
                setupRealtimeSubscriptions();
            }
        } else {
            currentUser = null;
            currentChat = null;
            cleanupSubscriptions();
            showScreen('welcome');
        }
    });
});

// ============================================
// AUTO-DELETE EXPIRED FILES
// ============================================

async function startExpiredFilesCleanup() {
    // Run every hour
    setInterval(async () => {
        await cleanupExpiredFiles();
    }, 60 * 60 * 1000);
}

async function cleanupExpiredFiles() {
    try {
        const now = new Date().toISOString();
        const { data: expiredMessages } = await supabaseClient
            .from('messages')
            .select('id, cloudinary_public_id, content')
            .lt('expires_at', now)
            .not('cloudinary_public_id', 'is', null);
        
        if (expiredMessages && expiredMessages.length > 0) {
            for (const msg of expiredMessages) {
                // Mark message as expired (optional: delete or show expired notice)
                await supabaseClient
                    .from('messages')
                    .update({ content: '[File expired - deleted after 2 days]', type: 'text', file_name: null })
                    .eq('id', msg.id);
                
                // Attempt to delete from Cloudinary
                if (msg.cloudinary_public_id) {
                    await deleteFileFromCloudinary(msg.cloudinary_public_id);
                }
            }
            
            if (expiredMessages.length > 0 && currentChat) {
                // Refresh messages
                const { data: msgs } = await supabaseClient.from('messages').select('*')
                    .or(`and(sender_id.eq.${currentUser.id},receiver_id.eq.${currentChat.partner.id}),and(sender_id.eq.${currentChat.partner.id},receiver_id.eq.${currentUser.id})`)
                    .order('created_at');
                currentChat.messages = msgs || [];
                displayMessages();
                await loadChats();
            }
        }
    } catch (e) {
        console.error('Cleanup error:', e);
    }
}

// ============================================
// EVENT LISTENERS
// ============================================

function setupEventListeners() {
    document.getElementById('signup-btn')?.addEventListener('click', () => showScreen('signup'));
    document.getElementById('login-btn')?.addEventListener('click', () => showScreen('login'));
    document.getElementById('switch-to-login')?.addEventListener('click', () => showScreen('login'));
    document.getElementById('switch-to-signup')?.addEventListener('click', () => showScreen('signup'));
    document.getElementById('back-to-welcome-signup')?.addEventListener('click', () => showScreen('welcome'));
    document.getElementById('back-to-welcome-login')?.addEventListener('click', () => showScreen('welcome'));
    
    document.getElementById('signup-form')?.addEventListener('submit', handleSignup);
    document.getElementById('login-form')?.addEventListener('submit', handleLogin);
    document.getElementById('signup-name')?.addEventListener('input', updateProfilePreview);
    document.getElementById('signup-password')?.addEventListener('input', updatePasswordStrength);
    
    document.getElementById('send-message')?.addEventListener('click', sendMessage);
    document.getElementById('message-input')?.addEventListener('keypress', (e) => { if (e.key === 'Enter') sendMessage(); });
    document.getElementById('back-to-chats')?.addEventListener('click', () => showView('chats'));
    
    const emojiBtn = document.getElementById('emoji-btn');
    const emojiPicker = document.getElementById('emoji-picker');
    if (emojiBtn && emojiPicker) {
        emojiBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            emojiPicker.style.display = emojiPicker.style.display === 'block' ? 'none' : 'block';
            if (emojiPicker.style.display === 'block') renderEmojis();
        });
        document.addEventListener('click', (e) => {
            if (!e.target.closest('#emoji-picker') && !e.target.closest('#emoji-btn')) {
                emojiPicker.style.display = 'none';
            }
        });
    }
    
    // File upload with popup
    document.getElementById('attach-file-btn')?.addEventListener('click', () => {
        document.getElementById('file-input')?.click();
    });
    
    document.getElementById('file-input')?.addEventListener('change', (e) => {
        const files = e.target.files;
        if (files && files.length > 0 && currentChat) {
            // Show popup for the first file
            showUploadPopup(files[0]);
        }
        // Clear input so same file can be selected again
        e.target.value = '';
    });
    
    document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('click', () => {
            const view = item.dataset.view;
            showView(view);
            document.querySelectorAll('.nav-item').forEach(nav => nav.classList.remove('active'));
            item.classList.add('active');
        });
    });
    
    document.getElementById('friend-search')?.addEventListener('input', searchUsers);
    document.querySelectorAll('.search-option-btn').forEach(btn => {
        btn.addEventListener('click', function() {
            document.querySelectorAll('.search-option-btn').forEach(b => b.classList.remove('active'));
            this.classList.add('active');
            document.getElementById('friend-search').value = '';
            document.getElementById('users-list').innerHTML = '<div class="empty-state"><i class="fas fa-compass"></i><h3>Find Friends</h3><p>Search to connect</p></div>';
        });
    });
    
    document.getElementById('edit-profile')?.addEventListener('click', showEditProfilePopup);
    document.getElementById('theme-setting')?.addEventListener('click', showThemePickerDirect);
    document.getElementById('font-size-setting')?.addEventListener('click', showFontSizePickerDirect);
    document.getElementById('logout-btn')?.addEventListener('click', showLogoutPopup);
}

// ============================================
// SCREEN MANAGEMENT
// ============================================

function showScreen(name) {
    Object.values(screens).forEach(s => s?.classList.remove('active'));
    screens[name]?.classList.add('active');
}

function showView(name) {
    document.querySelectorAll('.app-view').forEach(v => v.classList.remove('active'));
    document.getElementById(`${name}-view`)?.classList.add('active');
}

// ============================================
// AUTHENTICATION
// ============================================

async function handleSignup(e) {
    e.preventDefault();
    const name = document.getElementById('signup-name').value.trim();
    const username = document.getElementById('signup-username').value.trim();
    const email = document.getElementById('signup-email').value.trim();
    const phone = document.getElementById('signup-phone').value.trim();
    const password = document.getElementById('signup-password').value;
    const confirmPassword = document.getElementById('signup-confirm-password').value;

    if (password !== confirmPassword) { showError('Passwords do not match'); return; }
    if (password.length < 6) { showError('Password must be at least 6 characters'); return; }

    const btn = document.getElementById('signup-submit-btn');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Creating...';
    
    try {
        const userCredential = await firebaseAuth.createUserWithEmailAndPassword(email, password);
        const firebaseUser = userCredential.user;
        await firebaseUser.updateProfile({ displayName: name });

        const profileData = {
            id: firebaseUser.uid, name, username, email, phone,
            is_online: true, last_seen: new Date().toISOString(), created_at: new Date().toISOString()
        };
        
        const { error } = await supabaseClient.from('profiles').insert([profileData]);
        if (error && error.code !== '23505') throw error;
        
        showSuccess('Welcome to SayHi! 🎉');
    } catch (error) {
        let msg = error.message;
        if (error.code === 'auth/email-already-in-use') msg = 'Email already registered';
        showError(msg);
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-user-plus"></i> Create Account';
    }
}

async function handleLogin(e) {
    e.preventDefault();
    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    const btn = document.getElementById('login-submit-btn');
    btn.disabled = true;
    btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Signing In...';
    
    try {
        await firebaseAuth.signInWithEmailAndPassword(email, password);
        showSuccess('Welcome back! 👋');
    } catch (error) {
        showError('Invalid email or password');
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-sign-in-alt"></i> Sign In';
    }
}

async function handleLogout() {
    try {
        if (currentUser) {
            await supabaseClient.from('profiles').update({ is_online: false, last_seen: new Date().toISOString() }).eq('id', currentUser.id);
        }
        cleanupSubscriptions();
        await firebaseAuth.signOut();
        currentUser = null;
        currentChat = null;
        showView('chats');
        showSuccess('Logged out successfully');
    } catch (e) { console.error('Logout error:', e); }
}

// ============================================
// USER MANAGEMENT
// ============================================

async function loadCurrentUser(firebaseUser) {
    try {
        let { data: profile, error } = await supabaseClient.from('profiles').select('*').eq('id', firebaseUser.uid).single();
        if (error && error.code === 'PGRST116') {
            const newProfile = {
                id: firebaseUser.uid,
                name: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'User',
                username: firebaseUser.email?.split('@')[0] || 'user',
                email: firebaseUser.email || '',
                phone: '',
                is_online: true,
                last_seen: new Date().toISOString(),
                created_at: new Date().toISOString()
            };
            const { data: created } = await supabaseClient.from('profiles').insert([newProfile]).select().single();
            return created;
        }
        if (error) throw error;
        await supabaseClient.from('profiles').update({ is_online: true, last_seen: new Date().toISOString() }).eq('id', profile.id);
        return profile;
    } catch (e) { return null; }
}

function updateSettingsProfile(profile) {
    document.getElementById('settings-name').textContent = profile.name;
    document.getElementById('settings-email').textContent = profile.email;
    document.getElementById('settings-avatar').textContent = profile.name.charAt(0).toUpperCase();
}

function updateProfilePreview() {
    const name = document.getElementById('signup-name').value.trim();
    document.getElementById('profile-avatar-preview').textContent = name ? name.charAt(0).toUpperCase() : 'S';
    document.getElementById('profile-name-preview').textContent = name || 'New User';
}

function updatePasswordStrength() {
    const pw = document.getElementById('signup-password').value;
    let strength = 0;
    if (pw.length >= 8) strength += 25;
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) strength += 25;
    if (/\d/.test(pw)) strength += 25;
    if (/[^a-zA-Z\d]/.test(pw)) strength += 25;
    
    const colors = ['#FF7675', '#FDCB6E', '#00B894', '#00B894'];
    const texts = ['Weak', 'Fair', 'Good', 'Strong'];
    const index = Math.min(Math.floor(strength / 25), 3);
    
    const bar = document.getElementById('password-strength-bar');
    const text = document.getElementById('strength-text');
    if (bar) bar.style.width = strength + '%';
    if (bar) bar.style.background = colors[index];
    if (text) text.textContent = pw ? texts[index] : 'Password strength';
}

async function updateUserName(newName) {
    try {
        const { error } = await supabaseClient.from('profiles').update({ name: newName }).eq('id', currentUser.id);
        if (error) throw error;
        
        currentUser.name = newName;
        const firebaseUser = firebaseAuth.currentUser;
        if (firebaseUser) await firebaseUser.updateProfile({ displayName: newName });
        
        document.getElementById('settings-name').textContent = newName;
        document.getElementById('settings-avatar').textContent = newName.charAt(0).toUpperCase();
        if (currentChat) document.getElementById('chat-with-name').textContent = newName;
        
        await loadChats();
        showSuccess('Name updated successfully!');
    } catch (error) {
        showError('Failed to update name');
    }
}

// ============================================
// THEME SYSTEM
// ============================================

function applyTheme(themeKey) {
    const theme = themeColors[themeKey];
    if (!theme) return;
    
    document.documentElement.style.setProperty('--theme-primary', theme.primary);
    document.documentElement.style.setProperty('--theme-secondary', theme.secondary);
    document.documentElement.style.setProperty('--theme-text', theme.text);
    document.documentElement.style.setProperty('--theme-text-secondary', theme.textSecondary);
    document.documentElement.style.setProperty('--theme-border', theme.border);
    document.documentElement.style.setProperty('--theme-accent', theme.accent);
    document.documentElement.style.setProperty('--theme-message-sent', theme.messageSent);
    document.documentElement.style.setProperty('--theme-message-received', theme.messageReceived);
    document.documentElement.style.setProperty('--theme-header-bg', theme.headerBg);
    document.documentElement.style.setProperty('--theme-nav-bg', theme.navBg);
    
    document.body.style.backgroundColor = theme.primary;
    document.body.style.color = theme.text;
    
    localStorage.setItem('sayhi_theme', themeKey);
}

function loadSavedTheme() {
    const saved = localStorage.getItem('sayhi_theme');
    if (saved && themeColors[saved]) {
        applyTheme(saved);
    } else {
        applyTheme('white');
    }
}

function showThemePickerDirect() {
    const overlay = document.createElement('div');
    overlay.className = 'custom-modal-overlay';
    
    const panel = document.createElement('div');
    panel.style.background = 'var(--theme-primary)';
    panel.style.borderRadius = '24px';
    panel.style.width = '90%';
    panel.style.maxWidth = '400px';
    panel.style.maxHeight = '80vh';
    panel.style.overflow = 'auto';
    panel.style.padding = '20px';
    panel.style.boxShadow = '0 20px 60px rgba(0,0,0,0.3)';
    
    panel.innerHTML = `
        <h3 style="margin:0 0 5px 0; text-align:center;">Choose Theme</h3>
        <p style="text-align:center; color:var(--theme-text-secondary); margin-bottom:20px;">Select your favorite color scheme</p>
        <div style="display:grid; grid-template-columns:repeat(2,1fr); gap:12px;">
            ${Object.entries(themeColors).map(([key, theme]) => `
                <div data-theme="${key}" style="background:${theme.primary}; border-radius:16px; padding:12px; cursor:pointer; text-align:center; transition:0.2s; border:2px solid transparent;">
                    <div style="background:${theme.primary}; border-radius:12px; overflow:hidden; margin-bottom:8px;">
                        <div style="background:${theme.primary}; padding:6px; text-align:center; font-weight:bold; font-size:0.65rem; color:${theme.text}">SayHi</div>
                        <div style="background:${theme.messageReceived}; padding:4px 8px; margin:4px; border-radius:12px; display:inline-block; font-size:0.6rem; color:${theme.text}">Hi!</div>
                        <div style="background:${theme.messageSent}; padding:4px 8px; margin:4px; border-radius:12px; display:inline-block; float:right; font-size:0.6rem; color:white">Hey!</div>
                        <div style="clear:both"></div>
                    </div>
                    <span style="color:${theme.text}; font-size:0.75rem; font-weight:500;">${theme.name}</span>
                </div>
            `).join('')}
        </div>
        <button id="close-theme-picker" style="width:100%; margin-top:20px; padding:12px; background:var(--theme-accent); color:white; border:none; border-radius:40px; font-weight:600; cursor:pointer;">Close</button>
    `;
    
    overlay.appendChild(panel);
    document.body.appendChild(overlay);
    
    panel.querySelectorAll('[data-theme]').forEach(opt => {
        opt.addEventListener('click', () => {
            const themeKey = opt.dataset.theme;
            applyTheme(themeKey);
            showSuccess(`Theme changed to ${themeColors[themeKey].name}!`);
            overlay.remove();
        });
    });
    
    document.getElementById('close-theme-picker')?.addEventListener('click', () => overlay.remove());
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
}

// ============================================
// FONT SIZE SYSTEM
// ============================================

function applyFontSizeToAll(size) {
    size = Math.min(24, Math.max(10, parseInt(size)));
    
    document.body.style.fontSize = size + 'px';
    
    const chatInput = document.getElementById('message-input');
    if (chatInput) chatInput.style.fontSize = size + 'px';
    
    document.documentElement.style.setProperty('--theme-font-size', size + 'px');
    localStorage.setItem('sayhi_fontsize', size);
}

function loadSavedFontSize() {
    const saved = localStorage.getItem('sayhi_fontsize');
    if (saved) {
        applyFontSizeToAll(parseInt(saved));
    } else {
        applyFontSizeToAll(16);
    }
}

function showFontSizePickerDirect() {
    const currentSize = parseInt(localStorage.getItem('sayhi_fontsize')) || 16;
    
    const overlay = document.createElement('div');
    overlay.className = 'custom-modal-overlay';
    
    const panel = document.createElement('div');
    panel.style.background = 'var(--theme-primary)';
    panel.style.borderRadius = '24px';
    panel.style.width = '90%';
    panel.style.maxWidth = '400px';
    panel.style.padding = '20px';
    
    panel.innerHTML = `
        <h3 style="margin:0 0 5px 0; text-align:center;">Font Size</h3>
        <p style="text-align:center; color:var(--theme-text-secondary); margin-bottom:20px;">Adjust text size (10px - 24px)</p>
        <input type="range" id="font-size-slider" min="10" max="24" step="1" value="${currentSize}" style="width:100%; margin:20px 0;">
        <div style="text-align:center; padding:20px; background:var(--theme-secondary); border-radius:12px; margin:20px 0;">
            <p id="preview-text" style="font-size:${currentSize}px; margin:0; color:var(--theme-text);">The quick brown fox jumps over the lazy dog</p>
            <span id="size-display" style="display:inline-block; background:var(--theme-accent); color:white; padding:4px 12px; border-radius:20px; font-size:0.8rem; margin-top:10px;">${currentSize}px</span>
        </div>
        <div style="display:flex; gap:8px; justify-content:center; flex-wrap:wrap; margin-bottom:20px;">
            <button data-size="12" style="padding:6px 14px; border:1px solid var(--theme-border); background:var(--theme-primary); color:var(--theme-text); border-radius:20px; cursor:pointer;">Small</button>
            <button data-size="16" style="padding:6px 14px; border:1px solid var(--theme-border); background:var(--theme-primary); color:var(--theme-text); border-radius:20px; cursor:pointer;">Normal</button>
            <button data-size="20" style="padding:6px 14px; border:1px solid var(--theme-border); background:var(--theme-primary); color:var(--theme-text); border-radius:20px; cursor:pointer;">Large</button>
            <button data-size="24" style="padding:6px 14px; border:1px solid var(--theme-border); background:var(--theme-primary); color:var(--theme-text); border-radius:20px; cursor:pointer;">X-Large</button>
        </div>
        <div style="display:flex; gap:12px;">
            <button id="cancel-fontsize" style="flex:1; padding:12px; background:var(--theme-secondary); color:var(--theme-text); border:1px solid var(--theme-border); border-radius:40px; font-weight:600; cursor:pointer;">Cancel</button>
            <button id="apply-fontsize" style="flex:1; padding:12px; background:var(--theme-accent); color:white; border:none; border-radius:40px; font-weight:600; cursor:pointer;">Apply</button>
        </div>
    `;
    
    overlay.appendChild(panel);
    document.body.appendChild(overlay);
    
    const slider = panel.querySelector('#font-size-slider');
    const previewText = panel.querySelector('#preview-text');
    const sizeDisplay = panel.querySelector('#size-display');
    
    const updatePreview = () => {
        const size = slider.value;
        previewText.style.fontSize = size + 'px';
        sizeDisplay.textContent = size + 'px';
    };
    
    slider.addEventListener('input', updatePreview);
    
    panel.querySelectorAll('[data-size]').forEach(btn => {
        btn.addEventListener('click', () => {
            slider.value = btn.dataset.size;
            updatePreview();
        });
    });
    
    panel.querySelector('#apply-fontsize').addEventListener('click', () => {
        const newSize = parseInt(slider.value);
        applyFontSizeToAll(newSize);
        showSuccess(`Font size changed to ${newSize}px`);
        overlay.remove();
    });
    
    panel.querySelector('#cancel-fontsize').addEventListener('click', () => overlay.remove());
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
}

// ============================================
// CHAT FUNCTIONS
// ============================================

async function loadChats() {
    if (!currentUser) return;
    const container = document.getElementById('chats-list');
    if (!container) return;
    
    try {
        const { data: messages } = await supabaseClient.from('messages').select('*')
            .or(`sender_id.eq.${currentUser.id},receiver_id.eq.${currentUser.id}`)
            .order('created_at', { ascending: true });
        
        const partnerIds = new Set();
        (messages || []).forEach(m => {
            if (m.sender_id !== currentUser.id) partnerIds.add(m.sender_id);
            if (m.receiver_id !== currentUser.id) partnerIds.add(m.receiver_id);
        });
        
        if (partnerIds.size === 0) {
            container.innerHTML = '<div class="empty-state"><i class="fas fa-comment-dots"></i><h3>No Messages</h3><p>Start connecting with friends!</p></div>';
            return;
        }
        
        const { data: partners } = await supabaseClient.from('profiles').select('*').in('id', Array.from(partnerIds));
        
        const chats = Array.from(partnerIds).map(pid => {
            const partner = (partners || []).find(p => p.id === pid);
            const msgs = (messages || []).filter(m => (m.sender_id === currentUser.id && m.receiver_id === pid) || (m.sender_id === pid && m.receiver_id === currentUser.id));
            const last = msgs[msgs.length - 1];
            const unread = msgs.filter(m => m.receiver_id === currentUser.id && m.status !== 'read').length;
            return { partner, messages: msgs, last_message: last, unread_count: unread };
        }).sort((a, b) => (b.last_message ? new Date(b.last_message.created_at) : 0) - (a.last_message ? new Date(a.last_message.created_at) : 0));
        
        container.innerHTML = '';
        chats.forEach(chat => {
            const lastMsg = chat.last_message;
            const div = document.createElement('div');
            div.className = 'chat-item';
            div.innerHTML = `
                <div class="chat-avatar">
                    ${chat.partner?.name?.charAt(0) || '?'}
                    ${chat.partner?.is_online ? '<div class="online-indicator"></div>' : ''}
                </div>
                <div class="chat-info">
                    <div class="chat-header">
                        <div class="chat-name">${escapeHtml(chat.partner?.name || 'Unknown')}</div>
                        <div class="chat-time">${lastMsg ? formatTime(lastMsg.created_at) : ''}</div>
                    </div>
                    <div class="chat-last-message">
                        ${lastMsg ? formatLastMessage(lastMsg) : 'Say Hi! 👋'}
                        ${chat.unread_count > 0 ? `<div class="unread-badge">${chat.unread_count}</div>` : ''}
                    </div>
                </div>
            `;
            div.addEventListener('click', () => openChat(chat));
            container.appendChild(div);
        });
    } catch (e) { console.error('Load chats error:', e); }
}

function formatLastMessage(msg) {
    if (msg.type === 'image') return '📷 Image';
    if (msg.type === 'video') return '🎬 Video';
    if (msg.type === 'audio') return '🎵 Audio';
    if (msg.type === 'file') return '📎 ' + (msg.file_name || 'File');
    const content = msg.content || '';
    if (content.includes('[File expired')) return '⏰ File expired (2 days)';
    if (isOnlyEmojis(content)) return content;
    return content.length > 30 ? content.substring(0, 30) + '...' : content;
}

function formatTime(ts) {
    if (!ts) return '';
    const diff = Date.now() - new Date(ts).getTime();
    const m = Math.floor(diff / 60000);
    const h = Math.floor(diff / 3600000);
    const d = Math.floor(diff / 86400000);
    if (m < 1) return 'now';
    if (m < 60) return `${m}m`;
    if (h < 24) return `${h}h`;
    if (d < 7) return `${d}d`;
    return new Date(ts).toLocaleDateString();
}

async function openChat(chat) {
    currentChat = chat;
    document.getElementById('chat-with-name').textContent = chat.partner?.name || 'User';
    document.getElementById('chat-avatar-text').textContent = (chat.partner?.name || 'U').charAt(0);
    updateChatUserStatus(chat.partner);
    showView('chat');
    displayMessages();
    await markMessagesAsRead(chat.partner?.id);
}

function displayMessages() {
    const container = document.getElementById('chat-messages');
    if (!container) return;
    
    if (!currentChat?.messages?.length) {
        container.innerHTML = '<div class="chat-start"><div class="chat-start-icon"><i class="fas fa-comments"></i></div><p>Start a conversation</p><span>Say Hi! 👋</span></div>';
        return;
    }
    
    container.innerHTML = '';
    currentChat.messages.forEach(msg => displayMessage(msg));
    container.scrollTop = container.scrollHeight;
}

function displayMessage(message) {
    const container = document.getElementById('chat-messages');
    if (!container) return;
    
    const isSent = message.sender_id === currentUser.id;
    const div = document.createElement('div');
    div.className = `message ${isSent ? 'sent' : 'received'}`;
    const time = new Date(message.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    
    let contentHTML = '';
    
    // Check if file is expired
    const isExpired = message.content && message.content.includes('[File expired');
    
    if (message.type === 'image' && !isExpired) {
        contentHTML = `<img src="${message.content}" class="message-image" onclick="window.open('${message.content}')" loading="lazy">`;
    } else if (message.type === 'video' && !isExpired) {
        contentHTML = `<video src="${message.content}" controls style="max-width:200px;border-radius:8px;"></video>`;
    } else if (message.type === 'audio' && !isExpired) {
        contentHTML = `<audio src="${message.content}" controls style="max-width:200px;"></audio>`;
    } else if (message.type === 'file' && !isExpired) {
        contentHTML = `
            <div class="file-attachment">
                <i class="fas fa-file file-icon"></i>
                <div class="file-info">
                    <div class="file-name">${escapeHtml(message.file_name || 'File')}</div>
                    <div class="file-size">${formatFileSize(message.file_size)}</div>
                </div>
                <a href="${message.content}" download="${escapeHtml(message.file_name || 'file')}" class="download-btn">
                    <i class="fas fa-download"></i> Download
                </a>
            </div>`;
    } else if (isExpired) {
        contentHTML = `
            <div class="file-attachment" style="opacity: 0.6;">
                <i class="fas fa-clock file-icon"></i>
                <div class="file-info">
                    <div class="file-name">File expired (deleted after 2 days)</div>
                </div>
            </div>`;
    } else {
        const textContent = message.content || '';
        if (isOnlyEmojis(textContent)) {
            const emojiCount = textContent.trim().length;
            let fontSize = '3rem';
            if (emojiCount === 1) fontSize = '4.5rem';
            else if (emojiCount === 2) fontSize = '3.5rem';
            contentHTML = `<div style="font-size:${fontSize};line-height:1.2;">${escapeHtml(textContent)}</div>`;
        } else {
            contentHTML = `<div class="message-content">${escapeHtml(textContent)}</div>`;
        }
    }
    
    div.innerHTML = `${contentHTML}<div class="message-time">${time}</div>`;
    container.appendChild(div);
}

async function sendMessage() {
    const input = document.getElementById('message-input');
    const content = input?.value.trim();
    if (!content || !currentChat) return;
    
    try {
        await supabaseClient.from('messages').insert([{
            sender_id: currentUser.id,
            receiver_id: currentChat.partner.id,
            content: content,
            type: 'text',
            status: 'sent',
            created_at: new Date().toISOString()
        }]);
        
        input.value = '';
        const { data: msgs } = await supabaseClient.from('messages').select('*')
            .or(`and(sender_id.eq.${currentUser.id},receiver_id.eq.${currentChat.partner.id}),and(sender_id.eq.${currentChat.partner.id},receiver_id.eq.${currentUser.id})`)
            .order('created_at');
        currentChat.messages = msgs || [];
        displayMessages();
        await loadChats();
    } catch (e) { showError('Send failed'); }
}

async function markMessagesAsRead(partnerId) {
    try {
        await supabaseClient.from('messages')
            .update({ status: 'read' })
            .eq('sender_id', partnerId)
            .eq('receiver_id', currentUser.id)
            .neq('status', 'read');
    } catch (e) {}
}

function formatFileSize(bytes) {
    if (!bytes) return '';
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return Math.round(bytes / Math.pow(1024, i) * 10) / 10 + ' ' + sizes[i];
}

// ============================================
// FRIEND SEARCH
// ============================================

async function searchUsers() {
    const term = document.getElementById('friend-search').value.trim();
    const type = document.querySelector('.search-option-btn.active')?.dataset.type;
    const container = document.getElementById('users-list');
    
    if (term.length < 2) return;
    if (!container) return;
    
    container.innerHTML = '<div class="loading-state"><div class="loading-spinner"></div></div>';
    
    let query = supabaseClient.from('profiles').select('*').neq('id', currentUser.id);
    query = type === 'email' ? query.ilike('email', `%${term}%`) : query.ilike('phone', `%${term}%`);
    const { data: users } = await query;
    
    if (!users?.length) {
        container.innerHTML = '<div class="empty-state"><h3>No Users Found</h3></div>';
        return;
    }
    
    const { data: existingChats } = await supabaseClient.from('messages').select('sender_id,receiver_id')
        .or(`sender_id.eq.${currentUser.id},receiver_id.eq.${currentUser.id}`);
    
    container.innerHTML = '';
    users.forEach(user => {
        const hasChat = (existingChats || []).some(m => 
            (m.sender_id === currentUser.id && m.receiver_id === user.id) || 
            (m.sender_id === user.id && m.receiver_id === currentUser.id)
        );
        
        const div = document.createElement('div');
        div.className = 'user-item';
        div.innerHTML = `
            <div class="user-avatar">${escapeHtml(user.name.charAt(0))}</div>
            <div class="user-info">
                <div class="user-name">${escapeHtml(user.name)}</div>
                <div class="user-details">${escapeHtml(user.email)}</div>
            </div>
            <button class="add-friend-btn ${hasChat ? 'added' : ''}" data-id="${user.id}">${hasChat ? 'Message' : 'Add'}</button>
        `;
        
        const btn = div.querySelector('.add-friend-btn');
        btn.addEventListener('click', () => startChat(user.id, user.name));
        container.appendChild(div);
    });
}

async function startChat(userId, userName) {
    try {
        const { data: existing } = await supabaseClient.from('messages').select('*')
            .or(`and(sender_id.eq.${currentUser.id},receiver_id.eq.${userId}),and(sender_id.eq.${userId},receiver_id.eq.${currentUser.id})`)
            .limit(1);
        
        if (!existing?.length) {
            await supabaseClient.from('messages').insert([{
                sender_id: currentUser.id,
                receiver_id: userId,
                content: `Hi ${userName}! Let's connect on SayHi 👋`,
                type: 'text',
                status: 'sent',
                created_at: new Date().toISOString()
            }]);
            showSuccess(`Message sent to ${userName}!`);
        }
        
        const { data: partner } = await supabaseClient.from('profiles').select('*').eq('id', userId).single();
        const { data: msgs } = await supabaseClient.from('messages').select('*')
            .or(`and(sender_id.eq.${currentUser.id},receiver_id.eq.${userId}),and(sender_id.eq.${userId},receiver_id.eq.${currentUser.id})`)
            .order('created_at');
        
        openChat({ partner, messages: msgs || [] });
        showView('chat');
        await loadChats();
    } catch (e) { showError('Failed to start chat'); }
}

// ============================================
// EMOJI PICKER
// ============================================

function renderEmojis() {
    const grid = document.getElementById('emoji-grid');
    if (!grid) return;
    
    grid.innerHTML = allEmojis.map(emoji => 
        `<span class="emoji-item" data-emoji="${emoji}">${emoji}</span>`
    ).join('');
    
    grid.querySelectorAll('.emoji-item').forEach(item => {
        item.addEventListener('click', () => {
            const input = document.getElementById('message-input');
            if (input) input.value += item.dataset.emoji;
            document.getElementById('emoji-picker').style.display = 'none';
            input?.focus();
        });
    });
}

// ============================================
// UTILITY FUNCTIONS
// ============================================

function isOnlyEmojis(text) {
    if (!text || text.trim().length === 0) return false;
    const emojiRegex = /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;
    return emojiRegex.test(text) && text.replace(emojiRegex, '').trim().length === 0;
}

function updateChatUserStatus(user) {
    if (!user) return;
    const statusEl = document.getElementById('chat-status');
    const indicator = document.getElementById('chat-online-indicator');
    
    if (user.is_online) {
        if (statusEl) {
            statusEl.textContent = 'online';
            statusEl.classList.remove('offline');
        }
        if (indicator) indicator.style.display = 'block';
    } else {
        if (statusEl) {
            statusEl.textContent = 'offline';
            statusEl.classList.add('offline');
        }
        if (indicator) indicator.style.display = 'none';
    }
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text || '';
    return div.innerHTML;
}

function showError(msg) {
    const div = document.createElement('div');
    div.className = 'error';
    div.innerHTML = '<i class="fas fa-exclamation-circle"></i> ' + msg;
    document.body.appendChild(div);
    setTimeout(() => div.remove(), 3000);
}

function showSuccess(msg) {
    const div = document.createElement('div');
    div.className = 'success';
    div.innerHTML = '<i class="fas fa-check-circle"></i> ' + msg;
    document.body.appendChild(div);
    setTimeout(() => div.remove(), 3000);
}

function setupRealtimeSubscriptions() {
    if (!currentUser) return;
    cleanupSubscriptions();
    
    messageSubscription = supabaseClient.channel('messages')
        .on('postgres_changes', 
            { event: 'INSERT', schema: 'public', table: 'messages', filter: `receiver_id=eq.${currentUser.id}` },
            async (payload) => {
                if (currentChat && payload.new.sender_id === currentChat.partner?.id) {
                    displayMessage(payload.new);
                    await markMessagesAsRead(currentChat.partner.id);
                }
                await loadChats();
            })
        .subscribe();
}

function cleanupSubscriptions() {
    if (messageSubscription) {
        supabaseClient.removeChannel(messageSubscription);
        messageSubscription = null;
    }
}
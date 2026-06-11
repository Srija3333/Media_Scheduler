let currentUser = JSON.parse(localStorage.getItem('currentUser'));

function updateNavbar() {
    const navbar = document.getElementById('navbar');
    if (!navbar) return;
    navbar.innerHTML = `
        <a href="index.html">Home</a>
        ${currentUser ? '<a href="dashboard.html">Dashboard</a>' : ''}
        ${currentUser ? '<a href="scheduled.html">Scheduled Items</a>' : ''}
        ${currentUser ? '' : '<a href="login.html">Login</a>'}
        ${currentUser ? '' : '<a href="signup.html">Signup</a>'}
        ${currentUser ? '<a href="#" onclick="logout()">Logout</a>' : ''}
    `;
}

function logout() {
    localStorage.removeItem('currentUser');
    currentUser = null;
    window.location.href = 'index.html';
}

function toggleInputFields() {
    const itemType = document.getElementById('item-type').value;
    document.getElementById('message-group').style.display = itemType === 'message' ? 'block' : 'none';
    document.getElementById('file-group').style.display = itemType !== 'message' ? 'block' : 'none';
    document.getElementById('photo-preview').style.display = 'none';
    document.getElementById('video-preview').style.display = 'none';
    document.getElementById('media-file').value = '';
}

if (document.getElementById('media-file')) {
    document.getElementById('media-file').addEventListener('change', function (event) {
        const file = event.target.files[0];
        const photoPreview = document.getElementById('photo-preview');
        const videoPreview = document.getElementById('video-preview');
        photoPreview.style.display = 'none';
        videoPreview.style.display = 'none';

        if (file) {
            const reader = new FileReader();
            reader.onload = function (e) {
                if (file.type.startsWith('image/')) {
                    photoPreview.src = e.target.result;
                    photoPreview.style.display = 'block';
                } else if (file.type.startsWith('video/')) {
                    videoPreview.src = e.target.result;
                    videoPreview.style.display = 'block';
                }
            };
            reader.readAsDataURL(file);
        }
    });
}

async function signup() {
    const username = document.getElementById('signup-username').value;
    const email = document.getElementById('signup-email').value;
    const password = document.getElementById('signup-password').value;
    const errorDiv = document.getElementById('signup-error');
    const successDiv = document.getElementById('signup-success');

    errorDiv.textContent = '';
    successDiv.textContent = '';

    try {
        const response = await fetch('/api/signup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, email, password })
        });
        const data = await response.json();
        if (response.ok) {
            successDiv.textContent = data.message;
            setTimeout(() => window.location.href = 'login.html', 2000);
        } else {
            errorDiv.textContent = data.error;
        }
    } catch (err) {
        errorDiv.textContent = 'Error signing up';
    }
}

async function login() {
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;
    const errorDiv = document.getElementById('login-error');

    errorDiv.textContent = '';

    try {
        const response = await fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });
        const data = await response.json();
        if (response.ok) {
            currentUser = data.user;
            localStorage.setItem('currentUser', JSON.stringify(currentUser));
            window.location.href = 'dashboard.html';
        } else {
            errorDiv.textContent = data.error;
        }
    } catch (err) {
        errorDiv.textContent = 'Error logging in';
    }
}

async function scheduleItem() {
    if (!currentUser) {
        window.location.href = 'login.html';
        return;
    }

    const recipient = document.getElementById('recipient').value;
    const itemType = document.getElementById('item-type').value;
    const content = document.getElementById('message-content').value;
    const mediaFile = document.getElementById('media-file').files[0];
    const sendTime = document.getElementById('send-time').value;
    const errorDiv = document.getElementById('schedule-error');
    const successDiv = document.getElementById('schedule-success');

    errorDiv.textContent = '';
    successDiv.textContent = '';

    const formData = new FormData();
    formData.append('user_id', currentUser.id);
    formData.append('recipient', recipient);
    formData.append('item_type', itemType);
    formData.append('content', content);
    formData.append('send_time', sendTime);
    if (mediaFile) formData.append('media_file', mediaFile);

    try {
        const response = await fetch('/api/schedule', {
            method: 'POST',
            body: formData
        });
        const data = await response.json();
        if (response.ok) {
            successDiv.textContent = data.message;
            document.getElementById('recipient').value = '';
            document.getElementById('message-content').value = '';
            document.getElementById('media-file').value = '';
            document.getElementById('send-time').value = '';
            document.getElementById('photo-preview').style.display = 'none';
            document.getElementById('video-preview').style.display = 'none';
        } else {
            errorDiv.textContent = data.error;
        }
    } catch (err) {
        errorDiv.textContent = 'Error scheduling item';
    }
}

async function loadItems() {
    if (!currentUser) {
        window.location.href = 'login.html';
        return;
    }

    const itemsList = document.getElementById('items-list');
    itemsList.innerHTML = '';

    try {
        const response = await fetch(`/api/items/${currentUser.id}`);
        const data = await response.json();
        if (response.ok) {
            data.items.forEach(item => {
                const itemDiv = document.createElement('div');
                itemDiv.className = 'item';
                let contentHtml = `
                    <p><strong>Recipient:</strong> ${item.recipient}</p>
                    <p><strong>Type:</strong> ${item.type}</p>
                `;
                if (item.type === 'message') {
                    contentHtml += `<p><strong>Message:</strong> ${item.content}</p>`;
                } else if (item.type === 'photo') {
                    contentHtml += `<img src="${item.media_path}" style="max-width: 200px; margin-top: 10px;">`;
                } else if (item.type === 'video') {
                    contentHtml += `<video src="${item.media_path}" style="max-width: 200px; margin-top: 10px;" controls></video>`;
                }
                contentHtml += `
                    <p><strong>Send Time:</strong> ${item.send_time}</p>
                    <p><strong>Status:</strong> ${item.status}</p>
                    <button onclick="deleteItem(${item.id})">Delete</button>
                `;
                itemDiv.innerHTML = contentHtml;
                itemsList.appendChild(itemDiv);
            });
        } else {
            itemsList.innerHTML = '<p>Error loading items</p>';
        }
    } catch (err) {
        itemsList.innerHTML = '<p>Error loading items</p>';
    }
}

async function deleteItem(itemId) {
    try {
        const response = await fetch(`/api/items/${itemId}`, {
            method: 'DELETE'
        });
        const data = await response.json();
        if (response.ok) {
            loadItems();
        } else {
            alert(data.error);
        }
    } catch (err) {
        alert('Error deleting item');
    }
}
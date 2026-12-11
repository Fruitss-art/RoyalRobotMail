/* ==========================================================================
   ROYAL ROBOT MAIL - CONSOLIDATED JAVASCRIPT (SUPABASE + EMAILJS + REALTIME)
   Strict Role Separation: Customer Flow vs. Worker Flow
   ========================================================================== */

// 1. CONFIGURATION — PASTE YOUR 3 REMAINING KEYS BELOW
const SUPABASE_URL = 'https://mnzdzjgfoaereumdbxwc.supabase.co/rest/v1/';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1uemR6amdmb2FlcmV1bWRieHdjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYwODE5ODcsImV4cCI6MjExMTY1Nzk4N30.dFXlgflwE2Us_3rn_BsrSLSaLd3tQr-3cxG4H1p95mU';

const EMAILJS_PUBLIC_KEY = 'n7Xr_AjoVjFVLlHuI';
const EMAILJS_SERVICE_ID = 'service_9kozram';
const EMAILJS_TEMPLATE_ID = 'template_lzccbfm';

// Initialize Supabase & EmailJS clients
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
if (window.emailjs) {
    emailjs.init({ publicKey: EMAILJS_PUBLIC_KEY });
}

/* =======================================
   HELPER: UNIQUE QR TOKEN & 4-DIGIT PIN
   ======================================= */
function generateDeliveryCredentials() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const part1 = Math.floor(1000 + Math.random() * 9000);
    let part2 = '';
    for (let i = 0; i < 4; i++) {
        part2 += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    const qrToken = `RRM-${part1}-${part2}`;
    const backupPin = String(Math.floor(1000 + Math.random() * 9000));
    const qrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(qrToken)}`;

    return { qrToken, backupPin, qrCodeUrl };
}

/* =======================================
   ROLE-BASED ROUTE GUARD & INITIALIZATION
   ======================================= */
document.addEventListener('DOMContentLoaded', async () => {
    const body = document.body;
    const activeRole = sessionStorage.getItem('rrm_role');

    // Enforce strict role isolation across pages
    if (body.classList.contains('page-tracking')) {
        if (activeRole === 'worker') {
            window.location.href = 'worker-dashboard.html';
            return;
        }
        const { data: { session } } = await supabaseClient.auth.getSession();
        if (!session && activeRole !== 'customer') {
            window.location.href = 'login.html';
            return;
        }
        await initTrackingPage(session);
    }

    if (body.classList.contains('page-worker-dashboard')) {
        if (activeRole !== 'worker') {
            window.location.href = 'worker-login.html';
            return;
        }
        await initWorkerDashboard();
    }

    if (body.classList.contains('page-register') && activeRole === 'worker') {
        window.location.href = 'worker-dashboard.html';
    }
});

/* =======================================
   SHARED UI HELPERS (NOTIFICATIONS & INPUTS)
   ======================================= */
let toastTimeout;

function showNotification(title, message) {
    const toast = document.getElementById('toastNotification');
    if (!toast) return;
    document.getElementById('toastTitle').textContent = title;
    document.getElementById('toastMessage').textContent = message;

    toast.classList.remove('translate-y-24', 'opacity-0');
    toast.classList.add('translate-y-0', 'opacity-100');

    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
        hideToast();
    }, 4000);
}

function hideToast() {
    const toast = document.getElementById('toastNotification');
    if (!toast) return;
    toast.classList.add('translate-y-24', 'opacity-0');
    toast.classList.remove('translate-y-0', 'opacity-100');
}

function clearError(fieldId) {
    const input = document.getElementById(fieldId);
    const errorElement = document.getElementById(fieldId + 'Error');
    if (input) {
        input.classList.remove('input-error');
        input.removeAttribute('aria-invalid');
    }
    if (errorElement) {
        errorElement.classList.add('hidden');
    }
}

function toggleTooltip(id) {
    const el = document.getElementById(id);
    if (el) {
        el.classList.toggle('hidden');
    }
}

function hideTooltip(id) {
    setTimeout(() => {
        const el = document.getElementById(id);
        if (el) el.classList.add('hidden');
    }, 200);
}

function togglePasswordVisibility(inputId, iconId) {
    const pwdInput = document.getElementById(inputId);
    const eyeIcon = document.getElementById(iconId);
    if (!pwdInput || !eyeIcon) return;

    if (pwdInput.type === 'password') {
        pwdInput.type = 'text';
        eyeIcon.innerHTML = `<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858-5.908a10.05 10.05 0 014.122-.963c4.478 0 8.268 2.943 9.542 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21M3 3l18 18"/>`;
    } else {
        pwdInput.type = 'password';
        eyeIcon.innerHTML = `<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-4.477 0-8.268-2.943-9.542-7z"/>`;
    }
}

/* =======================================
   HOMEPAGE TRACKING SEARCH ROUTING
   ======================================= */
function handleTrackingSearch(event) {
    event.preventDefault();
    const parcelInput = document.getElementById('parcel-id');
    const officeInput = document.getElementById('office-room');
    const parcelError = document.getElementById('parcel-id-error');

    const parcelVal = parcelInput ? parcelInput.value.trim() : '';
    const officeVal = officeInput ? officeInput.value.trim() : '';

    if (parcelVal.length < 3) {
        if (parcelError) parcelError.classList.remove('hidden');
        if (parcelInput) parcelInput.focus();
        return;
    }

    if (parcelError) parcelError.classList.add('hidden');

    // Store optional lookup input before redirecting to Secure Login Page
    sessionStorage.setItem('rrm_lookup_parcel_id', parcelVal.toUpperCase());
    if (officeVal) {
        sessionStorage.setItem('rrm_lookup_office_room', officeVal.toUpperCase());
    }

    window.location.href = 'login.html';
}

/* =======================================
   CUSTOMER LOGIN LOGIC (SUPABASE AUTH)
   ======================================= */
function validateLoginField(fieldId) {
    const input = document.getElementById(fieldId);
    const errorElement = document.getElementById(fieldId + 'Error');
    let isValid = true;

    if (!input) return true;
    const val = input.value.trim();

    if (fieldId === 'email') {
        if (val.length < 3) isValid = false;
    } else if (fieldId === 'password') {
        if (val.length < 1) isValid = false;
    }

    if (!isValid) {
        input.classList.add('input-error');
        if (errorElement) errorElement.classList.remove('hidden');
    } else {
        input.classList.remove('input-error');
        if (errorElement) errorElement.classList.add('hidden');
    }

    return isValid;
}

async function handleLoginSubmit(e) {
    e.preventDefault();
    const isEmailValid = validateLoginField('email');
    const isPasswordValid = validateLoginField('password');

    if (!isEmailValid || !isPasswordValid) {
        showNotification('Form Error', 'Please enter your email address and password.');
        return;
    }

    const emailVal = document.getElementById('email').value.trim().toLowerCase();
    const passwordVal = document.getElementById('password').value;

    const { data, error } = await supabaseClient.auth.signInWithPassword({
        email: emailVal,
        password: passwordVal
    });

    if (error || !data.user) {
        const emailInput = document.getElementById('email');
        const passwordInput = document.getElementById('password');
        if (emailInput) emailInput.classList.add('input-error');
        if (passwordInput) passwordInput.classList.add('input-error');
        showNotification(
            'Authentication Failed',
            error?.message || 'Invalid customer email or password. Please use a valid customer account.'
        );
        return;
    }

    sessionStorage.setItem('rrm_role', 'customer');
    sessionStorage.setItem('rrm_customer_user', data.user.email);
    window.location.href = 'tracking.html';
}

async function handleCustomerLogout() {
    await supabaseClient.auth.signOut();
    sessionStorage.removeItem('rrm_role');
    sessionStorage.removeItem('rrm_customer_name');
    sessionStorage.removeItem('rrm_customer_user');
    sessionStorage.removeItem('rrm_office_room');
    sessionStorage.removeItem('rrm_parcel_id');
    sessionStorage.removeItem('rrm_parcel_status');
    sessionStorage.removeItem('rrm_lookup_parcel_id');
    sessionStorage.removeItem('rrm_lookup_office_room');
    window.location.href = 'index.html';
}

function showForgotPasswordModal(e) {
    e.preventDefault();
    const modal = document.getElementById('forgotModal');
    if (modal) modal.classList.remove('hidden');
}

function closeForgotModal() {
    const modal = document.getElementById('forgotModal');
    if (modal) modal.classList.add('hidden');
}

async function handleForgotSubmit(e) {
    e.preventDefault();
    const email = document.getElementById('forgotEmail').value.trim();
    await supabaseClient.auth.resetPasswordForEmail(email);
    closeForgotModal();
    showNotification('Password Reset', `Instructions to reset your password have been sent to ${email}.`);
}

/* =======================================
   REGISTRATION FLOW (2-STEP CUSTOMER FLOW)
   ======================================= */
let currentRegStep = 1;

function validateRegField(fieldId) {
    const input = document.getElementById(fieldId);
    const errorElement = document.getElementById(fieldId + 'Error');
    let isValid = true;
    let customMsg = '';

    if (!input) return true;
    const val = input.value.trim();

    if (fieldId === 'firstName') {
        if (val.length < 2) isValid = false;
    } else if (fieldId === 'lastName') {
        if (val.length < 2) isValid = false;
    } else if (fieldId === 'email') {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (val === '') {
            isValid = false;
            customMsg = 'Please enter an email address.';
        } else if (!emailRegex.test(val)) {
            isValid = false;
            customMsg = 'Please enter a valid email address (e.g. name@domain.com).';
        }
        if (customMsg && document.getElementById('emailErrorText')) {
            document.getElementById('emailErrorText').textContent = customMsg;
        }
    } else if (fieldId === 'phone') {
        const digitsOnly = val.replace(/\D/g, '');
        if (digitsOnly.length < 7) isValid = false;
    } else if (fieldId === 'officeRoom') {
        if (val.length < 2) isValid = false;
    } else if (fieldId === 'password') {
        if (val.length < 8) isValid = false;
    } else if (fieldId === 'confirmPassword') {
        const pwdVal = document.getElementById('password') ? document.getElementById('password').value : '';
        if (val === '' || val !== pwdVal) isValid = false;
    }

    if (!isValid) {
        input.classList.add('input-error');
        input.setAttribute('aria-invalid', 'true');
        if (errorElement) errorElement.classList.remove('hidden');
    } else {
        input.classList.remove('input-error');
        input.removeAttribute('aria-invalid');
        if (errorElement) errorElement.classList.add('hidden');
    }

    return isValid;
}

// Step 1 Next Button Handler
function handleStep1Next(e) {
    e.preventDefault();

    const isFirstNameValid = validateRegField('firstName');
    const isLastNameValid = validateRegField('lastName');
    const isEmailValid = validateRegField('email');
    const isPhoneValid = validateRegField('phone');

    if (isFirstNameValid && isLastNameValid && isEmailValid && isPhoneValid) {
        const emailVal = document.getElementById('email').value.trim();
        document.getElementById('summaryEmail').textContent = emailVal;
        goToRegStep(2);
    } else {
        const firstInvalid = document.querySelector('#step1Card .input-error');
        if (firstInvalid) firstInvalid.focus();
    }
}

// Step 2 Submit Button Handler -> Redirects directly to tracking.html
async function handleStep2Submit(e) {
    e.preventDefault();

    const isOfficeValid = validateRegField('officeRoom');
    const isPassValid = validateRegField('password');
    const isConfirmValid = validateRegField('confirmPassword');

    if (!isOfficeValid || !isPassValid || !isConfirmValid) {
        const firstInvalid = document.querySelector('#step2Card .input-error');
        if (firstInvalid) firstInvalid.focus();
        return;
    }

    const firstNameVal = document.getElementById('firstName').value.trim();
    const lastNameVal = document.getElementById('lastName').value.trim();
    const emailVal = document.getElementById('email').value.trim().toLowerCase();
    const phoneVal = document.getElementById('phone').value.trim();
    const officeRoomVal = document.getElementById('officeRoom').value.trim().toUpperCase();
    const passwordVal = document.getElementById('password').value;

    const { error } = await supabaseClient.auth.signUp({
        email: emailVal,
        password: passwordVal,
        options: {
            data: {
                first_name: firstNameVal,
                last_name: lastNameVal,
                phone_number: phoneVal,
                office_room: officeRoomVal
            }
        }
    });

    if (error) {
        showNotification('Registration Error', error.message);
        return;
    }

    sessionStorage.setItem('rrm_role', 'customer');
    sessionStorage.setItem('rrm_customer_name', `${firstNameVal} ${lastNameVal}`);
    sessionStorage.setItem('rrm_customer_user', emailVal);
    sessionStorage.setItem('rrm_office_room', officeRoomVal);

    window.location.href = 'tracking.html';
}

function goToRegStep(stepNum) {
    currentRegStep = stepNum;

    const step1Card = document.getElementById('step1Card');
    const step2Card = document.getElementById('step2Card');
    const stepIndicatorText = document.getElementById('stepIndicatorText');
    const stepNameText = document.getElementById('stepNameText');
    const progressBarFill = document.getElementById('progressBarFill');
    const progressBarContainer = document.getElementById('progressBarContainer');

    if (stepNum === 1) {
        step1Card.classList.remove('hidden');
        step2Card.classList.add('hidden');

        stepIndicatorText.textContent = 'Step 1 of 2';
        stepNameText.textContent = 'Personal Details';
        progressBarFill.style.width = '50%';
        if (progressBarContainer) progressBarContainer.setAttribute('aria-valuenow', '50');

        document.getElementById('pageTitle').textContent = 'Personal account';
        document.getElementById('pageSubtitle').textContent = 'We just need a few details.';
    } else if (stepNum === 2) {
        step1Card.classList.add('hidden');
        step2Card.classList.remove('hidden');

        stepIndicatorText.textContent = 'Step 2 of 2';
        stepNameText.textContent = 'Office & Security';
        progressBarFill.style.width = '100%';
        if (progressBarContainer) progressBarContainer.setAttribute('aria-valuenow', '100');

        document.getElementById('pageTitle').textContent = 'Security Setup';
        document.getElementById('pageSubtitle').textContent = 'Enter your office room and set a password.';
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function handleBackClick() {
    if (currentRegStep > 1) {
        goToRegStep(currentRegStep - 1);
    } else {
        window.location.href = 'login.html';
    }
}

/* =======================================
   TRACKING PAGE LOGIC (LIVE + REALTIME)
   ======================================= */
const StateConfigs = {
    delivered: {
        title: "It's delivered",
        subtitle: "Parcel delivered - over and out",
        progressPercent: "100%",
        showCollectionCard: false,
        activeEventIndex: 1
    },
    out_for_delivery: {
        title: "Robot is next to your office",
        subtitle: "Check your email for your QR code and Collection code",
        progressPercent: "80%",
        showCollectionCard: true,
        activeEventIndex: 2
    },
    transit: {
        title: "In Transit",
        subtitle: "Robot left the post, 3 stops before yours",
        progressPercent: "50%",
        showCollectionCard: false,
        activeEventIndex: 4
    },
    processing: {
        title: "Processing",
        subtitle: "Your parcel is currently being processed at the autonomous distribution hub.",
        progressPercent: "35%",
        showCollectionCard: false,
        activeEventIndex: 5
    },
    prepped: {
        title: "Parcel being prepped",
        subtitle: "Your package is being sorted at the autonomous distribution center.",
        progressPercent: "15%",
        showCollectionCard: false,
        activeEventIndex: 6
    }
};

function mapStatusToStateKey(statusText) {
    if (!statusText) return 'delivered';
    const normalized = statusText.trim().toLowerCase();
    if (normalized === 'processing') return 'processing';
    if (normalized === 'out for delivery') return 'out_for_delivery';
    if (normalized === 'in transit') return 'transit';
    if (normalized === 'prepped') return 'prepped';
    return 'delivered';
}

async function initTrackingPage(session) {
    const userEmail = session?.user?.email || sessionStorage.getItem('rrm_customer_user');
    const lookupParcel = sessionStorage.getItem('rrm_lookup_parcel_id');

    let query = supabaseClient
        .from('deliveries')
        .select('*')
        .order('created_at', { ascending: false });

    if (lookupParcel) {
        query = query.eq('tracking_id', lookupParcel);
    } else if (userEmail) {
        query = query.ilike('recipient_email', userEmail);
    }

    const { data: deliveries } = await query;
    const activeDelivery = deliveries && deliveries.length > 0 ? deliveries[0] : null;

    if (activeDelivery) {
        renderTrackingDelivery(activeDelivery);
        supabaseClient
            .channel('customer-parcel-live')
            .on(
                'postgres_changes',
                { event: 'UPDATE', schema: 'public', table: 'deliveries', filter: `tracking_id=eq.${activeDelivery.tracking_id}` },
                (payload) => renderTrackingDelivery(payload.new)
            )
            .subscribe();
    } else {
        const trackingDisplay = document.getElementById('tracking-id-value');
        if (trackingDisplay) trackingDisplay.innerText = lookupParcel || 'NO ACTIVE PARCEL';
        setDemoState('processing');
    }
}

function renderTrackingDelivery(delivery) {
    const trackingDisplay = document.getElementById('tracking-id-value');
    if (trackingDisplay) trackingDisplay.innerText = delivery.tracking_id;

    const stateKey = mapStatusToStateKey(delivery.status);
    setDemoState(stateKey);

    const subtitleEl = document.getElementById('hero-subtitle');
    if (subtitleEl) {
        subtitleEl.innerText = `${StateConfigs[stateKey].subtitle} (${delivery.recipient_name} - Room ${delivery.room})`;
    }
}

function setDemoState(stateKey) {
    const config = StateConfigs[stateKey];
    if (!config) return;

    document.getElementById('hero-title').innerText = config.title;
    document.getElementById('hero-subtitle').innerText = config.subtitle;

    const progressSquare = document.getElementById('progress-square');
    progressSquare.style.right = (100 - parseInt(config.progressPercent, 10)) + '%';

    const collectionCard = document.getElementById('out-for-delivery-card');
    if (config.showCollectionCard) {
        collectionCard.classList.remove('hidden');
    } else {
        collectionCard.classList.add('hidden');
    }

    for (let i = 1; i <= 6; i++) {
        const marker = document.getElementById(`marker-${i}`);
        if (marker) {
            if (i === config.activeEventIndex) {
                marker.className = "w-3.5 h-3.5 bg-[#FFD200] flex-shrink-0 mt-1 shadow-2xs rounded-none";
            } else {
                marker.className = "w-3.5 h-3.5 bg-[#D1D5DB] flex-shrink-0 mt-1 rounded-none";
            }
        }
    }

    const dropdown = document.getElementById('stage-select-dropdown');
    if (dropdown && dropdown.value !== stateKey) {
        dropdown.value = stateKey;
    }
}

function copyTrackingNo() {
    const trackingNo = document.getElementById('tracking-id-value').innerText;
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(trackingNo).catch(() => {});
    } else {
        const tempInput = document.createElement('textarea');
        tempInput.value = trackingNo;
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand('copy');
        document.body.removeChild(tempInput);
    }
}

/* =======================================
   WORKER LOGIN LOGIC (SUPABASE RPC)
   ======================================= */
function validateWorkerField(fieldId) {
    const input = document.getElementById(fieldId);
    const errorElement = document.getElementById(fieldId + 'Error');
    let isValid = true;

    if (!input) return true;
    const val = input.value.trim();

    if (fieldId === 'workerId') {
        if (val.length < 2) isValid = false;
    } else if (fieldId === 'workerPassword') {
        if (val.length < 1) isValid = false;
    }

    if (!isValid) {
        input.classList.add('input-error');
        if (errorElement) errorElement.classList.remove('hidden');
    } else {
        input.classList.remove('input-error');
        if (errorElement) errorElement.classList.add('hidden');
    }

    return isValid;
}

async function handleWorkerLoginSubmit(e) {
    e.preventDefault();
    const isIdValid = validateWorkerField('workerId');
    const isPassValid = validateWorkerField('workerPassword');

    if (!isIdValid || !isPassValid) {
        showNotification('Staff Authentication Error', 'Please enter a valid Worker ID and Password.');
        return;
    }

    const workerIdVal = document.getElementById('workerId').value.trim().toUpperCase();
    const workerPassVal = document.getElementById('workerPassword').value;

    const { data, error } = await supabaseClient.rpc('verify_worker_login', {
        p_worker_id: workerIdVal,
        p_password: workerPassVal
    });

    if (error || !data || data.length === 0) {
        const idInput = document.getElementById('workerId');
        const passInput = document.getElementById('workerPassword');
        if (idInput) idInput.classList.add('input-error');
        if (passInput) passInput.classList.add('input-error');
        showNotification(
            'Staff Access Denied',
            'Invalid Worker ID or Password. Please use authorized worker credentials.'
        );
        return;
    }

    const worker = data[0];
    sessionStorage.setItem('rrm_role', 'worker');
    sessionStorage.setItem('rrm_worker_id', worker.worker_id);
    sessionStorage.setItem('rrm_worker_name', worker.full_name);
    sessionStorage.setItem('rrm_worker_role', worker.role);
    window.location.href = 'worker-dashboard.html';
}

function handleWorkerLogout() {
    sessionStorage.removeItem('rrm_role');
    sessionStorage.removeItem('rrm_worker_id');
    sessionStorage.removeItem('rrm_worker_name');
    sessionStorage.removeItem('rrm_worker_role');
    window.location.href = 'worker-login.html';
}

/* =======================================
   WORKER DASHBOARD LOGIC (LIVE + EMAILJS)
   ======================================= */
const DashboardData = {
    emergencyStop: false,
    compartments: [],
    dispatchQueue: [],
    failedDeliveries: [
        {
            id: 'FD-1',
            recipient: 'Engineering Office',
            room: 'Room Y8-214',
            reason: 'Recipient did not collect parcel within timeout period.',
            actionStatus: 'Awaiting Staff Action'
        },
        {
            id: 'FD-2',
            recipient: 'Admissions',
            room: 'Room Y8-108',
            reason: 'Recipient did not collect parcel within timeout period.',
            actionStatus: 'Awaiting Staff Action'
        }
    ]
};

async function initWorkerDashboard() {
    const workerBadge = document.getElementById('worker-badge-id');
    const savedWorkerId = sessionStorage.getItem('rrm_worker_id');
    const savedWorkerName = sessionStorage.getItem('rrm_worker_name');
    const savedWorkerRole = sessionStorage.getItem('rrm_worker_role');

    if (workerBadge && savedWorkerId) {
        workerBadge.textContent = savedWorkerName
            ? `${savedWorkerName} (${savedWorkerId}) • ${savedWorkerRole}`
            : `Staff ID: ${savedWorkerId}`;
    }

    injectVerificationKioskBar();
    await refreshWorkerDashboardData();

    supabaseClient
        .channel('worker-dashboard-live')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'deliveries' }, () => refreshWorkerDashboardData())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'compartments' }, () => refreshWorkerDashboardData())
        .on('postgres_changes', { event: '*', schema: 'public', table: 'robot_status' }, () => refreshWorkerDashboardData())
        .subscribe();
}

async function refreshWorkerDashboardData() {
    const [delivRes, compRes, robotRes] = await Promise.all([
        supabaseClient.from('deliveries').select('*').order('queue_order', { ascending: true }),
        supabaseClient.from('compartments').select('*').order('compartment_number', { ascending: true }),
        supabaseClient.from('robot_status').select('*').eq('id', 1).single()
    ]);

    if (delivRes.data) DashboardData.dispatchQueue = delivRes.data;
    if (compRes.data) DashboardData.compartments = compRes.data;
    if (robotRes.data) applyRobotStatusToUI(robotRes.data);

    renderCompartments();
    renderDispatchQueue();
    renderFailedDeliveries();
    renderCollections();
}

function applyRobotStatusToUI(robot) {
    DashboardData.emergencyStop = robot.emergency_stop;
    const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };

    setText('robot-status-val', robot.status);
    setText('robot-location-val', robot.current_location);
    setText('robot-dest-val', robot.destination);
    setText('robot-eta-val', robot.eta);
    setText('nav-floor-val', robot.floor);
    setText('nav-corridor-val', robot.corridor);
    setText('nav-room-val', robot.target_room);
    setText('nav-route-val', robot.route_state);
    setText('bat-charging-val', robot.charging_state);
    setText('bat-dock-val', robot.dock_state);
}

function showFeedback(text) {
    const box = document.getElementById('action-feedback');
    if (!box) return;
    box.textContent = text;
    box.classList.remove('hidden');
}

async function handleDispatchRobot() {
    if (DashboardData.emergencyStop) {
        showFeedback('Cannot dispatch robot while Emergency Stop is Activated.');
        return;
    }

    const workerId = sessionStorage.getItem('rrm_worker_id') || 'WRK001';
    const pendingDeliveries = DashboardData.dispatchQueue.filter(
        (d) => d.status === 'Processing' || d.status === 'Prepped' || d.status === 'Out for Delivery'
    );

    if (pendingDeliveries.length === 0) {
        showFeedback('No pending parcels in the Dispatch Queue.');
        return;
    }

    let emailedCount = 0;

    for (const item of pendingDeliveries) {
        const creds = item.qr_token && item.backup_pin
            ? {
                qrToken: item.qr_token,
                backupPin: item.backup_pin,
                qrCodeUrl: `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(item.qr_token)}`
              }
            : generateDeliveryCredentials();

        let emailSentFlag = item.qr_email_sent;

        if (!emailSentFlag && window.emailjs && EMAILJS_PUBLIC_KEY !== 'YOUR_EMAILJS_PUBLIC_KEY') {
            try {
                await emailjs.send(EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, {
                    to_name: item.recipient_name,
                    to_email: item.recipient_email,
                    tracking_id: item.tracking_id,
                    room_number: item.room,
                    compartment_number: String(item.compartment_number || '1'),
                    qr_code_url: creds.qrCodeUrl,
                    backup_pin: creds.backupPin
                });
                emailSentFlag = true;
                emailedCount++;
            } catch (err) {
                console.error('EmailJS Error:', err);
            }
        }

        await supabaseClient
            .from('deliveries')
            .update({
                status: 'Out for Delivery',
                qr_token: creds.qrToken,
                backup_pin: creds.backupPin,
                qr_email_sent: emailSentFlag,
                dispatched_by: workerId,
                dispatched_at: new Date().toISOString()
            })
            .eq('tracking_id', item.tracking_id);

        if (item.compartment_number) {
            await supabaseClient
                .from('compartments')
                .update({
                    status: 'Out for Delivery',
                    is_locked: true,
                    collection_state: 'Awaiting Collection',
                    verification_state: 'QR Code Issued',
                    current_tracking_id: item.tracking_id
                })
                .eq('compartment_number', item.compartment_number);
        }
    }

    const firstStop = pendingDeliveries[0];
    const dest = firstStop ? `${firstStop.room} ${firstStop.recipient_name} (${firstStop.tracking_id})` : 'Y8-118 Michael Brown (RRM002)';

    await supabaseClient
        .from('robot_status')
        .update({
            status: 'Delivering Mail',
            current_location: 'Floor 2 - Corridor B',
            destination: dest,
            eta: '2 Minutes',
            floor: 'Floor 2',
            corridor: 'Corridor B',
            target_room: firstStop ? firstStop.room : 'Y8-118',
            route_state: 'Active',
            charging_state: 'Not Charging',
            dock_state: 'Away From Dock'
        })
        .eq('id', 1);

    await refreshWorkerDashboardData();
    showFeedback(
        `Robot dispatched to ${dest}. Unique QR & 4-digit PIN saved (${emailedCount} new QR email(s) sent).`
    );
}

async function handleRecallToDock() {
    if (DashboardData.emergencyStop) {
        showFeedback('Cannot recall robot while Emergency Stop is Activated.');
        return;
    }

    await supabaseClient
        .from('robot_status')
        .update({
            status: 'Returning To Dock',
            current_location: 'Post Room Dock (Ground Floor)',
            destination: 'Post Room Dock',
            eta: '0 Minutes',
            floor: 'Ground Floor',
            corridor: 'Post Room Dock',
            target_room: 'Post Room',
            route_state: 'Docked',
            charging_state: 'Charging',
            dock_state: 'Docked'
        })
        .eq('id', 1);

    await refreshWorkerDashboardData();
    showFeedback('Robot recalled to Post Room Dock.');
}

async function toggleEmergencyStop() {
    const nextState = !DashboardData.emergencyStop;
    const btn = document.getElementById('btn-toggle-estop');
    const estopVal = document.getElementById('sys-estop-val');
    const motorsVal = document.getElementById('sys-motors-val');

    await supabaseClient
        .from('robot_status')
        .update({
            emergency_stop: nextState,
            status: nextState ? 'Emergency Stop Activated' : 'Delivering Mail',
            route_state: nextState ? 'Halted' : 'Active'
        })
        .eq('id', 1);

    if (nextState) {
        if (estopVal) { estopVal.textContent = 'Activated'; estopVal.className = 'font-bold text-[#D71920]'; }
        if (motorsVal) motorsVal.textContent = 'Disabled';
        if (btn) {
            btn.textContent = 'Reset Emergency Stop';
            btn.className = 'px-4 py-2.5 bg-white text-gray-900 border border-gray-400 text-sm font-bold cursor-pointer';
        }
    } else {
        if (estopVal) { estopVal.textContent = 'Not Activated'; estopVal.className = 'font-bold text-gray-900'; }
        if (motorsVal) motorsVal.textContent = 'Online';
        if (btn) {
            btn.textContent = 'Activate Emergency Stop';
            btn.className = 'px-4 py-2.5 bg-[#D71920] text-white text-sm font-bold cursor-pointer';
        }
    }

    await refreshWorkerDashboardData();
    showFeedback(nextState ? 'Emergency Stop Activated. Drive motors disabled.' : 'Emergency Stop Reset. Motor controllers online.');
}

function injectVerificationKioskBar() {
    const feedbackBox = document.getElementById('action-feedback');
    if (!feedbackBox || document.getElementById('rrm-verify-kiosk')) return;

    const kiosk = document.createElement('div');
    kiosk.id = 'rrm-verify-kiosk';
    kiosk.className = 'mb-6 p-4 bg-white border border-gray-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3';
    kiosk.innerHTML = `
        <div>
            <p class="text-xs font-black uppercase tracking-wider text-[#D71920]">Robot Collection Verification Kiosk</p>
            <p class="text-xs text-slate-600">Enter a recipient's QR Token (e.g. RRM-9941-X8K2) or 4-digit PIN (e.g. 6610) to unlock compartment & mark Delivered.</p>
        </div>
        <div class="flex items-center gap-2">
            <input id="kiosk-code-input" type="text" placeholder="QR Token or 4-Digit PIN" class="px-3 py-2 border border-gray-400 text-sm font-mono uppercase focus:outline-none" />
            <button type="button" onclick="handleVerifyDeliveryCode()" class="px-4 py-2 bg-[#111111] text-white text-xs font-bold uppercase cursor-pointer">
                Verify & Unlock
            </button>
        </div>
    `;
    feedbackBox.parentNode.insertBefore(kiosk, feedbackBox.nextSibling);
}

async function handleVerifyDeliveryCode() {
    const input = document.getElementById('kiosk-code-input');
    const code = input ? input.value.trim() : '';
    if (!code) {
        showFeedback('Please enter a QR token or 4-digit backup PIN to verify.');
        return;
    }

    const { data, error } = await supabaseClient.rpc('verify_delivery_code', { p_code: code });
    if (error || !data || !data.success) {
        showFeedback(data?.message || error?.message || 'Verification failed.');
        return;
    }

    if (input) input.value = '';
    await refreshWorkerDashboardData();
    showFeedback(
        `VERIFIED! Delivery ${data.tracking_id} for ${data.recipient_name} (Room ${data.room}) marked Delivered & Compartment ${data.compartment_number} unlocked.`
    );
}

function renderCompartments() {
    const container = document.getElementById('compartments-list');
    if (!container) return;

    container.innerHTML = DashboardData.compartments.map(comp => {
        const linkedDelivery = DashboardData.dispatchQueue.find(d => d.tracking_id === comp.current_tracking_id);
        if (comp.status === 'Empty' || !linkedDelivery) {
            return `
                <div class="p-4 border border-gray-300 bg-[#F2F2F2]/60 text-sm">
                    <p class="font-bold text-gray-900">Compartment ${comp.compartment_number}</p>
                    <p class="text-slate-600 mt-1">Status: <span class="font-semibold text-gray-900">Empty</span></p>
                </div>
            `;
        }
        return `
            <div class="p-4 border border-gray-300 bg-white text-sm">
                <p class="font-bold text-gray-900">Compartment ${comp.compartment_number}</p>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-1.5 text-slate-600">
                    <p>Recipient: <span class="font-semibold text-gray-900">${linkedDelivery.recipient_name}</span></p>
                    <p>Contents: <span class="font-semibold text-gray-900">${linkedDelivery.contents}</span></p>
                    <p>Status: <span class="font-semibold text-gray-900">${linkedDelivery.status}</span></p>
                </div>
            </div>
        `;
    }).join('');
}

function switchTab(tabId, clickedTab) {
    document.querySelectorAll('.nav-tab').forEach(tab => {
        tab.className = 'nav-tab pb-3 text-sm font-semibold text-slate-600 border-b-4 border-transparent whitespace-nowrap cursor-pointer';
    });
    clickedTab.className = 'nav-tab pb-3 text-sm font-bold text-[#D71920] border-b-4 border-[#D71920] whitespace-nowrap cursor-pointer';

    document.querySelectorAll('.tab-panel').forEach(panel => {
        panel.classList.add('hidden');
    });
    document.getElementById(`tab-${tabId}`)?.classList.remove('hidden');
}

function renderDispatchQueue() {
    const tbody = document.getElementById('queue-table-body');
    if (!tbody) return;

    tbody.innerHTML = DashboardData.dispatchQueue.map((item, idx) => `
        <tr>
            <td class="py-3 px-3 font-semibold text-gray-900">
                ${item.recipient_name} (${item.tracking_id})
                <span class="block text-xs text-slate-500">Status: ${item.status}${item.backup_pin && !item.code_expired ? ` • PIN: ${item.backup_pin}` : ''}</span>
            </td>
            <td class="py-3 px-3 text-gray-800">${item.room}</td>
            <td class="py-3 px-3 text-gray-800">${item.priority}</td>
            <td class="py-3 px-3 font-bold text-gray-900">${idx + 1}</td>
            <td class="py-3 px-3 text-right space-x-2">
                ${item.status === 'Out for Delivery' ? `
                    <button type="button" onclick="handleQuickMarkDelivered('${item.backup_pin || item.qr_token}')" class="px-3 py-1 bg-[#111111] text-white text-xs font-bold cursor-pointer">
                        Mark Delivered
                    </button>
                ` : ''}
                <button type="button" onclick="moveQueueItem(${idx}, -1)" ${idx === 0 ? 'disabled class="px-3 py-1 border border-gray-200 text-xs text-gray-400"' : 'class="px-3 py-1 border border-gray-300 text-xs font-semibold text-gray-900 bg-white cursor-pointer"'}>
                    Move Up
                </button>
                <button type="button" onclick="moveQueueItem(${idx}, 1)" ${idx === DashboardData.dispatchQueue.length - 1 ? 'disabled class="px-3 py-1 border border-gray-200 text-xs text-gray-400"' : 'class="px-3 py-1 border border-gray-300 text-xs font-semibold text-gray-900 bg-white cursor-pointer"'}>
                    Move Down
                </button>
            </td>
        </tr>
    `).join('');
}

async function handleQuickMarkDelivered(code) {
    const { data } = await supabaseClient.rpc('verify_delivery_code', { p_code: code });
    if (data?.success) {
        await refreshWorkerDashboardData();
        showFeedback(`Delivery ${data.tracking_id} marked Delivered and Compartment ${data.compartment_number} unlocked.`);
    }
}

async function moveQueueItem(index, direction) {
    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= DashboardData.dispatchQueue.length) return;
    const [moved] = DashboardData.dispatchQueue.splice(index, 1);
    DashboardData.dispatchQueue.splice(newIndex, 0, moved);

    for (let i = 0; i < DashboardData.dispatchQueue.length; i++) {
        await supabaseClient
            .from('deliveries')
            .update({ queue_order: i + 1 })
            .eq('tracking_id', DashboardData.dispatchQueue[i].tracking_id);
    }
    await refreshWorkerDashboardData();
    showFeedback(`Updated delivery order for ${moved.recipient_name} (${moved.room}).`);
}

async function reorderRouteByPriority() {
    const weight = { High: 1, Normal: 2, Low: 3 };
    DashboardData.dispatchQueue.sort((a, b) => {
        if (weight[a.priority] !== weight[b.priority]) {
            return weight[a.priority] - weight[b.priority];
        }
        return a.room.localeCompare(b.room);
    });
    for (let i = 0; i < DashboardData.dispatchQueue.length; i++) {
        await supabaseClient
            .from('deliveries')
            .update({ queue_order: i + 1 })
            .eq('tracking_id', DashboardData.dispatchQueue[i].tracking_id);
    }
    await refreshWorkerDashboardData();
    showFeedback('Route reordered by priority and floor/room sequence.');
}

async function addNewParcel(event) {
    event.preventDefault();
    const recipientName = document.getElementById('input-recipient').value.trim();
    const room = document.getElementById('input-room').value.trim().toUpperCase();
    const priority = document.getElementById('input-priority').value;
    const compNum = parseInt(document.getElementById('input-compartment').value, 10);
    const emailField = document.getElementById('input-email');
    const recipientEmail = emailField && emailField.value.trim()
        ? emailField.value.trim().toLowerCase()
        : `${recipientName.toLowerCase().replace(/[^a-z0-9]/g, '.')}@royalrobotmail.com`;

    if (!recipientName || !room) return;

    const trackingId = 'RRM' + Math.floor(100 + Math.random() * 900);
    const nextOrder = DashboardData.dispatchQueue.length + 1;

    const { error } = await supabaseClient.from('deliveries').insert({
        tracking_id: trackingId,
        recipient_name: recipientName,
        recipient_email: recipientEmail,
        room,
        contents: `${priority === 'High' ? 'Parcel' : 'Letter'} (${trackingId})`,
        priority,
        queue_order: nextOrder,
        compartment_number: compNum,
        status: 'Processing'
    });

    if (error) {
        showFeedback(`Database Error: ${error.message}`);
        return;
    }

    await supabaseClient
        .from('compartments')
        .update({
            status: 'Loaded',
            is_locked: true,
            is_open: false,
            collection_state: 'Pending',
            verification_state: 'Awaiting Dispatch',
            current_tracking_id: trackingId
        })
        .eq('compartment_number', compNum);

    event.target.reset();
    await refreshWorkerDashboardData();
    showFeedback(`Added ${recipientName} (${room} • ${trackingId}) to Dispatch Queue and Compartment ${compNum}.`);
}

function renderFailedDeliveries() {
    const container = document.getElementById('failed-deliveries-container');
    if (!container) return;

    container.innerHTML = DashboardData.failedDeliveries.map(item => `
        <div class="p-5 border border-gray-300 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="space-y-1 text-sm">
                <p class="font-bold text-gray-900 text-base">${item.recipient}</p>
                <p class="text-slate-600 font-medium">${item.room}</p>
                <p class="text-gray-800">${item.reason}</p>
                <p class="text-xs font-bold text-gray-900 pt-1">Status: ${item.actionStatus}</p>
            </div>
            <div class="flex flex-wrap gap-2.5 shrink-0">
                <button type="button" onclick="updateFailedDelivery('${item.id}', 'Rescheduled for Next Delivery Run')" class="px-4 py-2 bg-[#D71920] text-white text-sm font-bold cursor-pointer">
                    Reschedule
                </button>
                <button type="button" onclick="updateFailedDelivery('${item.id}', 'Returned To Post Room')" class="px-4 py-2 bg-white text-gray-900 text-sm font-bold border border-gray-400 cursor-pointer">
                    Return To Post Room
                </button>
            </div>
        </div>
    `).join('');
}

function updateFailedDelivery(id, newStatus) {
    const entry = DashboardData.failedDeliveries.find(f => f.id === id);
    if (!entry) return;
    entry.actionStatus = newStatus;
    renderFailedDeliveries();
    showFeedback(`${entry.recipient} (${entry.room}) updated: ${newStatus}.`);
}

function renderCollections() {
    const tbody = document.getElementById('collections-table-body');
    if (!tbody) return;

    tbody.innerHTML = DashboardData.compartments.map(comp => `
        <tr>
            <td class="py-3 px-3 font-bold text-gray-900">Compartment ${comp.compartment_number}</td>
            <td class="py-3 px-3 text-gray-800">${comp.is_locked ? 'Locked' : (comp.is_open ? 'Unlocked / Open' : 'Closed')}</td>
            <td class="py-3 px-3 text-gray-800">${comp.collection_state}</td>
            <td class="py-3 px-3 text-gray-800">${comp.verification_state}</td>
        </tr>
    `).join('');
}

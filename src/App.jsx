import React, { useState, useEffect } from 'react';
import './App.css';

const API_BASE = 'https://nutrify-backend-6cvk.onrender.com/api';

// Helper to decode JWT payload without external libraries
function parseJwt(token) {
  try {
    const base64Url = token.split('.')[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(jsonPayload);
  } catch {
    return null;
  }
}

// Formats YYYY-MM-DD input into M/D/YYYY to match backend stringDate format
function formatBackendDate(isoDate) {
  const [year, month, day] = isoDate.split('-');
  return `${Number(month)}/${Number(day)}/${year}`;
}

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('nutrify_token') || '');
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('nutrify_token');
    return saved ? parseJwt(saved) : null;
  });

  const [activeTab, setActiveTab] = useState('foods');
  const [isRegisterMode, setIsRegisterMode] = useState(false);
  const [toast, setToast] = useState({ text: '', isError: false });

  // Auth Form State
  const [authForm, setAuthForm] = useState({
    name: '',
    image: '',
    email: '',
    password: '',
    age: '',
    role: 'user',
  });

  // Foods State
  const [foods, setFoods] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [quantities, setQuantities] = useState({});

  // Tracking State
  const [trackList, setTrackList] = useState([]);
  const [selectedDate, setSelectedDate] = useState('');

  // Admin State
  const [usersList, setUsersList] = useState([]);
  const [newFood, setNewFood] = useState({
    name: '',
    calories: '',
    protein: '',
    carbs: '',
    fat: '',
    fiber: '',
  });

  const notify = (text, isError = false) => {
    setToast({ text, isError });
    setTimeout(() => setToast({ text: '', isError: false }), 4000);
  };

  useEffect(() => {
    if (token) {
      fetchAllFoods();
      if (user?.id) fetchAllUserTrack();
      if (user?.role === 'admin') fetchAllUsers();
    }
  }, [token]);

  // 1. POST /register & POST /login
  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    const endpoint = isRegisterMode ? '/register' : '/login';
    const payload = isRegisterMode
      ? { ...authForm, age: Number(authForm.age) || undefined }
      : { email: authForm.email, password: authForm.password };

    try {
      const res = await fetch(`${API_BASE}/users${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const contentType = res.headers.get('content-type');
      const data = contentType?.includes('application/json')
        ? await res.json()
        : { message: await res.text() };

      if (!res.ok) {
        notify(data.message || 'Authentication failed', true);
        return;
      }

      if (isRegisterMode) {
        notify(data.message || 'Registered successfully! Please log in.');
        setIsRegisterMode(false);
      } else if (data.token) {
        localStorage.setItem('nutrify_token', data.token);
        setToken(data.token);
        setUser(parseJwt(data.token));
        notify(data.message || 'Welcome back!');
      } else {
        notify(data.message || 'Login failed', true);
      }
    } catch {
      notify('Unable to reach server.', true);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('nutrify_token');
    setToken('');
    setUser(null);
    setFoods([]);
    setTrackList([]);
    setUsersList([]);
  };

  // 2. GET /foods (Protected)
  const fetchAllFoods = async () => {
    try {
      const res = await fetch(`${API_BASE}/foods/getfoods`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data)) {
        setFoods(data);
      } else {
        notify(data.message || 'Failed to load foods', true);
      }
    } catch {
      notify('Error fetching foods', true);
    }
  };

  // 3. GET /foods/:name
  const handleFoodSearch = async (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      fetchAllFoods();
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/foods/${encodeURIComponent(searchQuery)}`);
      const data = await res.json();
      if (Array.isArray(data)) {
        setFoods(data);
      } else {
        notify(data.message || 'No food found', true);
      }
    } catch {
      notify('Search failed', true);
    }
  };

  // 4. POST /addFoodTrack
  const handleTrackFood = async (food) => {
    if (!user?.id) return;
    const qty = Number(quantities[food._id]) || 1;
    const todayIso = new Date().toISOString().split('T')[0];

    const payload = {
      userId: user.id,
      foodId: food._id,
      quantity: qty,
      date: formatBackendDate(todayIso),
      details: {
        calories: (food.calories || 0) * qty,
        protein: (food.protein || 0) * qty,
        carbs: (food.carbs || 0) * qty,
        fat: (food.fat || 0) * qty,
        fiber: (food.fiber || 0) * qty,
      },
    };

    try {
      const res = await fetch(`${API_BASE}/tracks/addFoodTrack`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok) {
        notify(data.message || `Added ${food.name} to track!`);
        fetchAllUserTrack();
      } else {
        notify(data.message || 'Could not track item', true);
      }
    } catch {
      notify('Server error while tracking food', true);
    }
  };

  // 5. GET /mytrack/:id
  const fetchAllUserTrack = async () => {
    if (!user?.id) return;
    setSelectedDate('');
    try {
      const res = await fetch(`${API_BASE}/tracks/myTrack/${user.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (Array.isArray(data)) {
        setTrackList(data);
      } else {
        setTrackList([]);
      }
    } catch {
      notify('Error loading your food log', true);
    }
  };

  // 6. GET /mytrack/:id/:date
  const fetchTrackByDate = async (dateVal) => {
    setSelectedDate(dateVal);
    if (!dateVal) {
      fetchAllUserTrack();
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/tracks/myTrack/${user.id}/${dateVal}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (Array.isArray(data)) {
        setTrackList(data);
      } else {
        setTrackList([]);
      }
    } catch {
      notify('Error filtering by date', true);
    }
  };

  // 7. POST /addnewfood (Admin Only)
  const handleCreateFood = async (e) => {
    e.preventDefault();
    const payload = {
      name: newFood.name,
      image: newFood.image,
      calories: Number(newFood.calories),
      protein: Number(newFood.protein),
      carbs: Number(newFood.carbs),
      fat: Number(newFood.fat),
      fiber: Number(newFood.fiber),
    };

    try {
      const res = await fetch(`${API_BASE}/foods/addnewfood`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const contentType = res.headers.get('content-type');
      const data = contentType?.includes('application/json')
        ? await res.json()
        : { message: await res.text() };

      if (res.ok) {
        notify(data.message || 'New food added!');
        setNewFood({ name: '', image: '', calories: '', protein: '', carbs: '', fat: '', fiber: '' });
        fetchAllFoods();
      } else {
        notify(data.message || 'Admin access required', true);
      }
    } catch {
      notify('Failed to add new food', true);
    }
  };

  // 8. GET /users (Admin Only)
  const fetchAllUsers = async () => {
    try {
      const res = await fetch(`${API_BASE}/users/users`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setUsersList(Array.isArray(data) ? data : []);
      }
    } catch {
      // Non-admin or server error
    }
  };

  // Helper to resolve food info whether populated (by /:date) or unpopulated (by /:id)
  const resolveFoodDetails = (item) => {
    if (item.foodId && typeof item.foodId === 'object') {
      return item.foodId;
    }
    return foods.find((f) => f._id === item.foodId) || { name: 'Logged Food Item' };
  };

  // Calculate Totals for Track Tab
  const totals = trackList.reduce(
    (acc, item) => {
      const food = resolveFoodDetails(item);
      const qty = item.quantity || 1;
      acc.calories += item.details?.calories ?? (food.calories || 0) * qty;
      acc.protein += item.details?.protein ?? (food.protein || 0) * qty;
      acc.carbs += item.details?.carbs ?? (food.carbs || 0) * qty;
      acc.fat += item.details?.fat ?? (food.fat || 0) * qty;
      return acc;
    },
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );

  // ==================== AUTH VIEW ====================
  if (!token) {
    return (
      <div className="app-container">
        <div className="auth-wrapper glass-panel">
          <div className="auth-header">
            <div className="brand" style={{ fontSize: '1.8rem', marginBottom: '0.5rem' }}>
              Nutrify
            </div>
            <h1>{isRegisterMode ? 'Create Account' : 'Welcome Back'}</h1>
            <p>
              {isRegisterMode
                ? 'Start tracking your daily nutrition with clarity'
                : 'Sign in to access your food database & daily logs'}
            </p>
          </div>

          {toast.text && (
            <div className={`status-banner ${toast.isError ? 'error' : ''}`}>
              <span>{toast.text}</span>
            </div>
          )}

          <form onSubmit={handleAuthSubmit}>
            {isRegisterMode && (
              <>
                <div className="form-group">
                  <label>Full Name</label>
                  <input
                    className="glass-input"
                    type="text"
                    required
                    placeholder="Alex Rivera"
                    value={authForm.name}
                    onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Age</label>
                  <input
                    className="glass-input"
                    type="number"
                    placeholder="25"
                    value={authForm.age}
                    onChange={(e) => setAuthForm({ ...authForm, age: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Account Role</label>
                  <select
                    className="glass-select"
                    value={authForm.role}
                    onChange={(e) => setAuthForm({ ...authForm, role: e.target.value })}
                  >
                    <option value="user">User</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
              </>
            )}

            <div className="form-group">
              <label>Email Address</label>
              <input
                className="glass-input"
                type="email"
                required
                placeholder="you@example.com"
                value={authForm.email}
                onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label>Password</label>
              <input
                className="glass-input"
                type="password"
                required
                placeholder="••••••••"
                value={authForm.password}
                onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
              />
            </div>

            <button type="submit" className="gradient-btn" style={{ marginTop: '0.5rem' }}>
              {isRegisterMode ? 'Register' : 'Sign In'}
            </button>
          </form>

          <div className="toggle-link">
            {isRegisterMode ? 'Already have an account? ' : "Don't have an account? "}
            <span onClick={() => setIsRegisterMode(!isRegisterMode)}>
              {isRegisterMode ? 'Sign In' : 'Create one'}
            </span>
          </div>
        </div>
      </div>
    );
  }

  // ==================== DASHBOARD VIEW ====================
  return (
    <div className="app-container">
      {/* Navigation Bar */}
      <nav className="navbar glass-panel">
        <div className="brand">Nutrify</div>

        <div className="nav-tabs">
          <button
            className={`nav-btn ${activeTab === 'foods' ? 'active' : ''}`}
            onClick={() => setActiveTab('foods')}
          >
            Explore Foods
          </button>
          <button
            className={`nav-btn ${activeTab === 'track' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('track');
              fetchAllUserTrack();
            }}
          >
            My Food Track
          </button>
          {user?.role === 'admin' && (
            <button
              className={`nav-btn ${activeTab === 'admin' ? 'active' : ''}`}
              onClick={() => {
                setActiveTab('admin');
                fetchAllUsers();
              }}
            >
              Admin Studio
            </button>
          )}
        </div>

        <button className="logout-btn" onClick={handleLogout}>
          Logout
        </button>
      </nav>

      {/* Notification Toast */}
      {toast.text && (
        <div className={`status-banner ${toast.isError ? 'error' : ''}`}>
          <span>{toast.text}</span>
          <button
            style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer' }}
            onClick={() => setToast({ text: '', isError: false })}
          >
            ✕
          </button>
        </div>
      )}

      {/* TAB 1: EXPLORE & SEARCH FOODS (/foods & /foods/:name & /addFoodTrack) */}
      {activeTab === 'foods' && (
        <section className="glass-panel">
          <div className="section-header">
            <div>
              <h2>Food Catalog</h2>
              <p style={{ color: 'rgba(255,255,255,0.65)', fontSize: '0.9rem' }}>
                Search items and log servings directly to your daily intake
              </p>
            </div>

            <form className="search-bar" onSubmit={handleFoodSearch}>
              <input
                className="glass-input"
                type="text"
                placeholder="Search by food name..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <button type="submit" className="gradient-btn" style={{ width: 'auto' }}>
                Search
              </button>
              {searchQuery && (
                <button
                  type="button"
                  className="nav-btn"
                  onClick={() => {
                    setSearchQuery('');
                    fetchAllFoods();
                  }}
                >
                  Reset
                </button>
              )}
            </form>
          </div>

          <div className="card-grid">
            {foods.length === 0 ? (
              <p style={{ color: 'rgba(255,255,255,0.6)' }}>No food items available.</p>
            ) : (
              foods.map((food) => (
                <div key={food._id} className="food-card">
                  <div>
                    {food.image && (
                      <div className="food-image-wrap">
                        <img
                          src={food.image}
                          alt={food.name}
                          className="food-image"
                          onError={(e) => {
                            e.currentTarget.parentElement.style.display = 'none';
                          }}
                        />
                      </div>
                    )}
                    <div className="food-title">{food.name}</div>
                    <div className="macro-pills">
                      <span className="pill cal">{food.calories} kcal</span>
                      <span className="pill">P: {food.protein}g</span>
                      <span className="pill">C: {food.carbs}g</span>
                      <span className="pill">F: {food.fat}g</span>
                      {food.fiber !== undefined && <span className="pill">Fiber: {food.fiber}g</span>}
                    </div>
                  </div>

                  <div className="track-controls">
                    <input
                      type="number"
                      min="1"
                      className="qty-input"
                      value={quantities[food._id] || 1}
                      onChange={(e) =>
                        setQuantities({ ...quantities, [food._id]: e.target.value })
                      }
                    />
                    <button
                      className="gradient-btn pink"
                      onClick={() => handleTrackFood(food)}
                    >
                      + Log Meal
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* TAB 2: MY FOOD TRACK (/mytrack/:id & /mytrack/:id/:date) */}
      {activeTab === 'track' && (
        <section className="glass-panel">
          <div className="section-header">
            <div>
              <h2>Nutrition Log</h2>
              <p style={{ color: 'rgba(255,255,255,0.65)', fontSize: '0.9rem' }}>
                Logged in as {user?.email}
              </p>
            </div>

            <div className="filter-bar" style={{ marginBottom: 0 }}>
              <input
                type="date"
                className="glass-input"
                style={{ width: 'auto' }}
                value={selectedDate}
                onChange={(e) => fetchTrackByDate(e.target.value)}
              />
              <button className="nav-btn active" onClick={fetchAllUserTrack}>
                Show All History
              </button>
            </div>
          </div>

          <div className="summary-strip">
            <div className="stat-box">
              <h3>{Math.round(totals.calories)}</h3>
              <p>Total Calories</p>
            </div>
            <div className="stat-box">
              <h3>{Math.round(totals.protein)}g</h3>
              <p>Protein</p>
            </div>
            <div className="stat-box">
              <h3>{Math.round(totals.carbs)}g</h3>
              <p>Carbs</p>
            </div>
            <div className="stat-box">
              <h3>{Math.round(totals.fat)}g</h3>
              <p>Fats</p>
            </div>
          </div>

          <div className="card-grid">
            {trackList.length === 0 ? (
              <p style={{ color: 'rgba(255,255,255,0.6)' }}>
                No tracked meals found for this selection.
              </p>
            ) : (
              trackList.map((entry, idx) => {
                const food = resolveFoodDetails(entry);
                const qty = entry.quantity || 1;
                return (
                  <div key={entry._id || idx} className="food-card">
                    <div>
                      <div style={{ fontSize: '0.78rem', color: 'black', marginBottom: '0.3rem' }}>
                        {entry.date || 'Logged Entry'} • Qty: {qty}
                      </div>
                      <div className="food-title">{food.name}</div>
                      <div className="macro-pills">
                        <span className="pill cal">
                          {(food.calories || 0) * qty} kcal
                        </span>
                        <span className="pill">P: {(food.protein || 0) * qty}g</span>
                        <span className="pill">C: {(food.carbs || 0) * qty}g</span>
                        <span className="pill">F: {(food.fat || 0) * qty}g</span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* TAB 3: ADMIN STUDIO (/addnewfood & /users) */}
      {activeTab === 'admin' && user?.role === 'admin' && (
        <div className="admin-grid">
          {/* Add New Food Form */}
          <section className="glass-panel">
            <h2 style={{ marginBottom: '1rem' }}>Add New Food Item</h2>
            <form onSubmit={handleCreateFood}>
              <div className="form-group">
                <label>Food Name</label>
                <input
                  className="glass-input"
                  required
                  placeholder="Grilled Salmon"
                  value={newFood.name}
                  onChange={(e) => setNewFood({ ...newFood, name: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>Calories (kcal)</label>
                <input
                  className="glass-input"
                  type="number"
                  required
                  placeholder="208"
                  value={newFood.calories}
                  onChange={(e) => setNewFood({ ...newFood, calories: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>Image URL</label>
                <input
                  className="glass-input"
                  type="url"
                  placeholder="https://example.com/salmon.jpg"
                  value={newFood.image}
                  onChange={(e) => setNewFood({ ...newFood, image: e.target.value })}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div className="form-group">
                  <label>Protein (g)</label>
                  <input
                    className="glass-input"
                    type="number"
                    required
                    placeholder="20"
                    value={newFood.protein}
                    onChange={(e) => setNewFood({ ...newFood, protein: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Carbs (g)</label>
                  <input
                    className="glass-input"
                    type="number"
                    required
                    placeholder="0"
                    value={newFood.carbs}
                    onChange={(e) => setNewFood({ ...newFood, carbs: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Fat (g)</label>
                  <input
                    className="glass-input"
                    type="number"
                    required
                    placeholder="13"
                    value={newFood.fat}
                    onChange={(e) => setNewFood({ ...newFood, fat: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Fiber (g)</label>
                  <input
                    className="glass-input"
                    type="number"
                    placeholder="0"
                    value={newFood.fiber}
                    onChange={(e) => setNewFood({ ...newFood, fiber: e.target.value })}
                  />
                </div>
              </div>
              <button type="submit" className="gradient-btn" style={{ marginTop: '0.5rem' }}>
                Publish Food Item
              </button>
            </form>
          </section>

          {/* Registered Users List */}
          <section className="glass-panel">
            <h2 style={{ marginBottom: '1rem' }}>Registered Users ({usersList.length})</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {usersList.map((u) => (
                <div
                  key={u._id}
                  className="food-card"
                  style={{ flexDirection: 'row', alignItems: 'center', padding: '1rem 1.25rem' }}
                >
                  <div>
                    <div style={{ fontWeight: 700, color: '#111111' }}>
                      {u.name || 'Unnamed User'}
                    </div>
                    <div style={{ fontSize: '0.85rem', color: '#111111' }}>
                      {u.email}
                    </div>
                  </div>
                  <span className={`pill ${u.role === 'admin' ? 'cal' : ''}`}>
                    {u.role || 'user'}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
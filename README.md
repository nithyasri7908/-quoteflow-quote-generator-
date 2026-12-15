# ✨ QUOTEFLOW – Quote Generator with History

### Discover Words. Save Inspiration.

QUOTEFLOW is a full-stack web application that fetches random inspirational quotes from an external API, displays them to users, and stores every unique quote in a SQLite database.

Users can generate new quotes, explore previously fetched quotes, and view their recent quote history.

## 🚀 Features

- Generate random quotes from an external API.
- Display quote text and author.
- Automatically save unique quotes.
- Store quote history in SQLite.
- Display the latest 10 saved quotes.
- Prevent duplicate quote entries.
- Search quotes by text or author.
- Copy quotes to clipboard.
- Share quotes using the browser's share feature.
- Display quote statistics.
- Responsive design for mobile, tablet, and desktop.
- Dark and light mode.
- Friendly error messages when the API is unavailable.
- Persistent quote history using database storage.

## 🛠️ Technologies Used

### Frontend
- HTML5
- CSS3
- JavaScript

### Backend
- Python
- Flask
- Flask-CORS
- Requests

### Database
- SQLite

### External API
- DummyJSON Random Quotes API

### Deployment
- GitHub
- Netlify
- Render

## 🔗 External API

**API URL:**

https://dummyjson.com/quotes/random

The Flask backend requests random quotes from this external API using Python's Requests library.

The frontend communicates only with the Flask backend.

## ⚙️ Application Workflow

1. User opens the QUOTEFLOW website.
2. User clicks the Generate New Quote button.
3. Frontend sends a request to the Flask backend.
4. Flask fetches a random quote from the external API.
5. Backend validates the API response.
6. The quote is checked for duplicates.
7. Unique quotes are saved in SQLite.
8. The latest quote is displayed on the website.
9. The latest 10 saved quotes are displayed in the history section.

## 📡 API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/quote/random` | Fetch a random quote |
| GET | `/api/quotes/history` | Retrieve latest 10 quotes |
| GET | `/api/stats` | Retrieve quote statistics |
| GET | `/api/health` | Check backend health |

## 🗄️ Database Structure

Database Name: SQLite

Table Name: `quotes`

| Column | Description |
|---|---|
| id | Primary key |
| quote_text | Unique quote text |
| author | Quote author |
| fetched_at | Date and time fetched |

A UNIQUE constraint prevents duplicate quote text from being saved.

The database is initialized automatically when the backend starts.

## 📁 Project Structure

```text
quoteflow-quote-generator/
│
├── frontend/
│   ├── index.html
│   ├── style.css
│   └── script.js
│
├── backend/
│   ├── app.py
│   ├── database.py
│   └── requirements.txt
│
├── screenshots/
│   └── README.md
│
├── .gitignore
└── README.md
```

## 💻 Local Installation

### Step 1: Clone the Repository

```bash
git clone https://github.com/YOUR-USERNAME/quoteflow-quote-generator.git
```

### Step 2: Navigate to the Project

```bash
cd quoteflow-quote-generator
```

### Step 3: Install Backend Dependencies

```bash
cd backend
pip install -r requirements.txt
```

### Step 4: Start Flask Backend

```bash
python app.py
```

### Step 5: Open the Frontend

Open the `frontend/index.html` file using a browser or a local development server.

Configure the frontend API URL to point to your running Flask backend.

## 🌐 Deployment

### Frontend – Netlify

1. Push the project to GitHub.
2. Connect the GitHub repository to Netlify.
3. Set the frontend directory as the publish directory.
4. Configure the Render backend URL in the frontend API configuration.
5. Deploy the website.

### Backend – Render

1. Connect the GitHub repository to Render.
2. Create a Web Service.
3. Set the Root Directory to `backend`.
4. Set the Build Command:

```bash
pip install -r requirements.txt
```

5. Set the Start Command:

```bash
gunicorn app:app
```

6. Configure the required environment variables.
7. Configure CORS to allow the Netlify frontend.
8. Configure a Persistent Disk for SQLite database storage.

**Important:** Configure the database path to use the Render Persistent Disk mount path. Without persistent storage, SQLite history may not survive service replacement or redeployment.

## 🧪 Testing

The following requirements should be tested before submission:

- [ ] Random quote generation works.
- [ ] Quote text and author display correctly.
- [ ] Quotes are saved in SQLite.
- [ ] Latest 10 quotes appear in history.
- [ ] Duplicate quotes are not saved twice.
- [ ] History survives a backend restart.
- [ ] API failure displays a friendly message.
- [ ] Existing history remains visible during API failure.
- [ ] Copy quote functionality works.
- [ ] Share functionality works where supported.
- [ ] Frontend and backend communicate correctly.

## 🔮 Future Enhancements

- User login and registration.
- Favourite quotes collection.
- Categories for quotes.
- Daily quote notifications.
- Download quotes as images.
- Personal quote collections.
- More quote themes and customization.

## 🎯 Project Objective

The main objective of QUOTEFLOW is to develop an interactive quote generator that retrieves random quotes from an external API and maintains a persistent history of unique quotes using a Flask backend and SQLite database.

## 👨‍💻 Project Information

**Project Name:** QUOTEFLOW

**Project Type:** Full-Stack Web Development

**Repository Name:** `quoteflow-quote-generator`

**Frontend:** HTML, CSS, JavaScript

**Backend:** Python Flask

**Database:** SQLite

**Deployment:** Netlify and Render

---

### ✨ QUOTEFLOW
*Discover Words. Save Inspiration.*

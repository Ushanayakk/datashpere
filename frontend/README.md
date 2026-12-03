# Getting Started with Create React App

This project was bootstrapped with [Create React App](https://github.com/facebook/create-react-app).

## Available Scripts

In the project directory, you can run:

### `npm start`

Runs the app in the development mode.\
Open [http://localhost:3000](http://localhost:3000) to view it in your browser.

The page will reload when you make changes.\
You may also see any lint errors in the console.

### `npm test`

Launches the test runner in the interactive watch mode.\
See the section about [running tests](https://facebook.github.io/create-react-app/docs/running-tests) for more information.

### `npm run build`

Builds the app for production to the `build` folder.\
It correctly bundles React in production mode and optimizes the build for the best performance.

The build is minified and the filenames include the hashes.\
Your app is ready to be deployed!

See the section about [deployment](https://facebook.github.io/create-react-app/docs/deployment) for more information.

### `npm run eject`

**Note: this is a one-way operation. Once you `eject`, you can't go back!**

If you aren't satisfied with the build tool and configuration choices, you can `eject` at any time. This command will remove the single build dependency from your project.

Instead, it will copy all the configuration files and the transitive dependencies (webpack, Babel, ESLint, etc) right into your project so you have full control over them. All of the commands except `eject` will still work, but they will point to the copied scripts so you can tweak them. At this point you're on your own.

You don't have to ever use `eject`. The curated feature set is suitable for small and middle deployments, and you shouldn't feel obligated to use this feature. However we understand that this tool wouldn't be useful if you couldn't customize it when you are ready for it.

## Learn More

You can learn more in the [Create React App documentation](https://facebook.github.io/create-react-app/docs/getting-started).

To learn React, check out the [React documentation](https://reactjs.org/).

### Code Splitting

This section has moved here: [https://facebook.github.io/create-react-app/docs/code-splitting](https://facebook.github.io/create-react-app/docs/code-splitting)

### Analyzing the Bundle Size

This section has moved here: [https://facebook.github.io/create-react-app/docs/analyzing-the-bundle-size](https://facebook.github.io/create-react-app/docs/analyzing-the-bundle-size)

### Making a Progressive Web App

This section has moved here: [https://facebook.github.io/create-react-app/docs/making-a-progressive-web-app](https://facebook.github.io/create-react-app/docs/making-a-progressive-web-app)

### Advanced Configuration

This section has moved here: [https://facebook.github.io/create-react-app/docs/advanced-configuration](https://facebook.github.io/create-react-app/docs/advanced-configuration)

### Deployment

This section has moved here: [https://facebook.github.io/create-react-app/docs/deployment](https://facebook.github.io/create-react-app/docs/deployment)

### `npm run build` fails to minify

This section has moved here: [https://facebook.github.io/create-react-app/docs/troubleshooting#npm-run-build-fails-to-minify](https://facebook.github.io/create-react-app/docs/troubleshooting#npm-run-build-fails-to-minify)

3 layers- frontend(react),backend(node+express),database(mongo)

frontend- 
## index.js
it is a starting file.it Wraps entire app inside: BrowserRouter and DatasetContext Provider.
## App.js
it is a main routing file. it controls navigation between pages.(all pages are connected using React Router)
## DatasetContext.js
This is your GLOBAL STATE MANAGER.

It stores:

rawDataset
cleanDataset
history (undo/redo)
setRawDataset
setCleanDataset
Instead of passing props everywhere, I used Context API to manage dataset globally across all pages.

## DATA FLOW (IMPORTANT)
Step 1: Upload Dataset
User uploads file (Excel/CSV/etc)
Backend parses it
Stored in MongoDB
Sent to frontend as:
rawDataset

Step 2: Cleaning Page

👉 CleaningPage.jsx

This is your MAIN LOGIC PAGE.

It does:

mean, median, mode
min-max scaling
z-score
drop column
rename column
feature engineering
remove duplicates
remove nulls

CleaningPage acts as transformation engine where raw dataset is converted into clean dataset using different statistical and ML preprocessing techniques

## CLEANING COMPONENT FLOW
CleaningOperation.jsx

This is just UI + validation + selection logic.

It:

lets user select columns
takes input (rename, feature, datatype)
sends data to CleaningPage via onApply()

“CleaningOperation is a reusable UI component that handles user input and passes selected operations to main transformation engine.”

## TRANSFORMATION ENGINE (CORE LOGIC)

Inside CleaningPage.jsx:

apply(method, cols, extra)

This is YOUR CORE FUNCTION.

It handles:

📊 Statistical ops:
mean
median
mode
📉 Scaling:
minmax
zscore
🧹 Cleaning:
drop column
remove nulls
remove duplicates
🧠 Feature engineering:
new column creation

“apply() function acts as transformation engine that modifies dataset based on selected operation.

## VISUALIZATION PAGE

👉 Uses cleanDataset or rawDataset

## Pipelines and integrations

From the Cleaning page, save the successful cleaning actions as a named pipeline. Open **Pipelines & ETL** to upload another CSV, TXT, or XLSX file and preview the pipeline result; run history is retained by the backend.

The integrations screen also extracts JSON from public HTTP(S) APIs or rows from MongoDB/PostgreSQL, loads the active dataset to MongoDB or PostgreSQL (append/overwrite), and exports CSV or Parquet. PostgreSQL table/column names must already exist and use standard unquoted identifiers.

Cron schedules poll a selected local folder for new or changed CSV/TXT/XLSX files, apply a saved pipeline, and append the result to a MongoDB collection. Schedules are restored when the backend reconnects to MongoDB. Configure external database credentials in the form when needed; connection strings are sent for the operation and are not saved with the schedule.

charts (bar/line/pie)
user selects X and Y axis
data is dynamically rendered

“Visualization page converts dataset into charts for analysis using Chart.js.

## SAVED DATA PAGE

👉 SavedDataPage.jsx

Flow:

fetches datasets from MongoDB
shows list
preview dataset
open dataset → sends to dashboard
delete → only UI (not MongoDB)


“This page acts as dataset manager where all stored datasets are listed from MongoDB.

## SETTINGS PAGE

Handles:

reset dataset
export dataset


“Settings page controls dataset lifecycle like reset and export operations.

## Model:
models/Dataset.js

This defines MongoDB schema:

name: String,
columns: Array,
preview: Array,
type: raw/clean,
createdAt: Date
💡 Explain:

“Dataset model defines structure of how raw and cleaned datasets are stored in MongoDB.”
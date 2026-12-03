import React from "react";

import ReactDOM from "react-dom/client";

import "./index.css";

import App from "./App";

import {
  BrowserRouter,
} from "react-router-dom";

import {
  DatasetProvider,
} from "./context/DatasetContext";

// Mount the app with routing and shared dataset state available to every page.
const root =
  ReactDOM.createRoot(
    document.getElementById("root")
  );

root.render(

  <React.StrictMode>

    <BrowserRouter>

      <DatasetProvider>

        <App />

      </DatasetProvider>

    </BrowserRouter>

  </React.StrictMode>

);

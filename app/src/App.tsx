import React from "react";
import { BrowserRouter as Router, Routes, Route } from "react-router-dom";
import TokensStakingPage from "./pages/tokens-staking-page/tokens-staking-page.tsx";

const App: React.FC = () => {
    return (
        <Router>
            <Routes>
                <Route path="/" element={<TokensStakingPage />} />
            </Routes>
        </Router>
    );
};

export default App;
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './tide.css';

// Not using <StrictMode> on purpose: the double-mount it triggers in
// development would create two AudioContexts and two render loops.
createRoot(document.getElementById('root')).render(<App />);

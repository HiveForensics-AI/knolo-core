import ReactDOM from 'react-dom/client';

import App from './App';

export function mountKnoloApp(doc: Pick<Document, 'getElementById'> = document) {
  const rootElement = doc.getElementById('root');
  if (!rootElement) {
    throw new Error('Missing #root container element for Knolo ICP Search.');
  }
  const root = ReactDOM.createRoot(rootElement);
  root.render(<App />);
  return root;
}

if (typeof document !== 'undefined') {
  mountKnoloApp(document);
}

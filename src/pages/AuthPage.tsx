import React from 'react';
import { Navigate } from 'react-router-dom';

// Email/Password auth has been removed in favor of Name + Registration No identity.
export const AuthPage: React.FC = () => {
  return <Navigate to="/analytics" replace />;
};

export default AuthPage;

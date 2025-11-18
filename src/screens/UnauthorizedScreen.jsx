import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import './UnauthorizedScreen.css';

const UnauthorizedScreen = () => {
  const { logout, currentUser } = useAuth();

  return (
    <div className="unauthorized-container">
      <div className="unauthorized-content">
        <h1>Không có quyền truy cập</h1>
        <p>Bạn không có quyền truy cập vào trang này.</p>
        
        {currentUser && (
          <div className="action-buttons">
            {currentUser.role === 'admin' ? (
              <Link to="/admin/dashboard" className="action-button">
                Quay lại Dashboard
              </Link>
            ) : currentUser.role === 'tender_manager' ? (
              <Link to="/tender/dashboard" className="action-button">
                Quay lại Dashboard
              </Link>
            ) : (
              <Link to="/manager/dashboard" className="action-button">
                Quay lại Dashboard
              </Link>
            )}
            <button onClick={logout} className="action-button logout">
              Đăng xuất
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default UnauthorizedScreen; 
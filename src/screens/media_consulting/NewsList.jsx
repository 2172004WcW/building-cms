import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import callApi from '../../apis/handleApi';
import { toast } from 'react-toastify';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faNewspaper, faPlus, faTrash, faEye, faEdit, faImage } from '@fortawesome/free-solid-svg-icons';
import './MediaConsulting.css';

const NewsList = () => {
  const [newsList, setNewsList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState([]);
  const [successMessage, setSuccessMessage] = useState('');
  const [filterCategory, setFilterCategory] = useState('Tất cả');
  const [filterStatus, setFilterStatus] = useState('Tất cả');
  const [searchTerm, setSearchTerm] = useState('');
  const [searchDate, setSearchDate] = useState('');
  const [editingNews, setEditingNews] = useState(null);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    fetchNews();
    if (location.state?.successMessage) {
      setSuccessMessage(location.state.successMessage);
      setTimeout(() => setSuccessMessage(''), 3000);
    }
  }, [location.state]);

  const fetchNews = async () => {
    try {
      setLoading(true);
      const response = await callApi('/news');
      setNewsList(Array.isArray(response) ? response : []);
    } catch (error) {
      console.error('Error fetching news:', error);
      toast.error('Không thể tải danh sách tin tức');
      setNewsList([]);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Bạn có chắc muốn xóa tin tức này không?')) return;
    try {
      await callApi(`/news/${id}`, null, 'delete');
      setNewsList(prev => prev.filter(n => n.id !== id));
      setSelectedIds(prev => prev.filter(i => i !== id));
      toast.success('Xóa tin tức thành công!');
    } catch (error) {
      console.error('Error deleting news:', error);
      toast.error('Không thể xóa tin tức');
    }
  };

  const handleBulkDelete = async () => {
    if (!window.confirm(`Bạn có chắc muốn xóa ${selectedIds.length} tin tức đã chọn không?`)) return;
    try {
      await Promise.all(selectedIds.map(id => callApi(`/news/${id}`, null, 'delete')));
      setNewsList(prev => prev.filter(n => !selectedIds.includes(n.id)));
      setSelectedIds([]);
      toast.success('Đã xóa các tin tức được chọn!');
    } catch (error) {
      console.error('Error bulk deleting news:', error);
      toast.error('Không thể xóa một số tin tức');
    }
  };

  const handleEdit = (news) => {
    setEditingNews({ ...news });
  };

  const handleSaveEdit = async () => {
    if (!editingNews.title || !editingNews.content) {
      alert('Vui lòng điền đầy đủ thông tin!');
      return;
    }

    try {
      await callApi(`/news/${editingNews.id}`, editingNews, 'put');
      setNewsList(prev => prev.map(n => n.id === editingNews.id ? editingNews : n));
      setEditingNews(null);
      toast.success('Cập nhật tin tức thành công!');
    } catch (error) {
      console.error('Error updating news:', error);
      toast.error('Không thể cập nhật tin tức');
    }
  };

  const handleCancelEdit = () => {
    setEditingNews(null);
  };

  const toggleSelectAll = (e) => {
    setSelectedIds(e.target.checked ? filteredNews.map(n => n.id) : []);
  };

  const toggleSelect = (id) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const categories = ['Tất cả', ...Array.from(new Set(newsList.map(n => n.category).filter(Boolean)))];
  const statuses = ['Tất cả', 'published', 'draft'];

  const filteredNews = newsList.filter(news =>
    (filterCategory === 'Tất cả' || news.category === filterCategory) &&
    (filterStatus === 'Tất cả' || news.status === filterStatus) &&
    (news.title?.toLowerCase().includes(searchTerm.toLowerCase())) &&
    (searchDate ? new Date(news.sendDate).toLocaleDateString('vi-VN') === new Date(searchDate).toLocaleDateString('vi-VN') : true)
  );

  if (loading) {
    return (
      <div className="mc-spinner">
        <div className="spinner-border" role="status">
          <span className="visually-hidden">Loading...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="container-fluid py-4 mc-fade-in">
      {successMessage && (
        <div className="alert alert-success alert-dismissible fade show border-0 shadow-sm" style={{ borderRadius: '12px' }} role="alert">
          {successMessage}
          <button type="button" className="btn-close" onClick={() => setSuccessMessage('')}></button>
        </div>
      )}

      {/* Page Header */}
      <div className="mc-page-header">
        <h1 className="mc-page-title">
          <span className="mc-page-title-icon">
            <FontAwesomeIcon icon={faNewspaper} />
          </span>
          Danh sách Tin Tức
        </h1>
        <div className="mc-btn-group">
          <Link to="/media-consulting/news/create" className="mc-btn mc-btn-primary">
            <FontAwesomeIcon icon={faPlus} />
            Tạo mới
          </Link>
          {selectedIds.length > 0 && (
            <button onClick={handleBulkDelete} className="mc-btn mc-btn-danger">
              <FontAwesomeIcon icon={faTrash} />
              Xóa {selectedIds.length} tin
            </button>
          )}
        </div>
      </div>

      {/* Filter Section */}
      <div className="mc-filter-section">
        <div className="mc-filter-row">
          <input
            type="text"
            className="mc-form-control"
            placeholder="Tìm kiếm theo tiêu đề..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <select
            className="mc-form-select"
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
          >
            {categories.map(cat => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
          <select
            className="mc-form-select"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
          >
            {statuses.map(status => (
              <option key={status} value={status}>
                {status === 'Tất cả' ? 'Tất cả' : status === 'published' ? 'Đã xuất bản' : 'Nháp'}
              </option>
            ))}
          </select>
          <input
            type="date"
            className="mc-form-control"
            value={searchDate}
            onChange={(e) => setSearchDate(e.target.value)}
          />
        </div>
      </div>

      {filteredNews.length === 0 ? (
        <div className="mc-empty-container">
          <div className="mc-empty-icon">
            <FontAwesomeIcon icon={faNewspaper} />
          </div>
          <div className="mc-empty-title">Không có tin tức nào</div>
          <div className="mc-empty-text">Chưa có tin tức phù hợp với bộ lọc của bạn</div>
        </div>
      ) : (
        <div className="mc-data-card">
          <div className="mc-table-wrapper">
            <table className="mc-table">
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    onChange={toggleSelectAll}
                    checked={selectedIds.length === filteredNews.length && filteredNews.length > 0}
                  />
                </th>
                <th>Tiêu đề</th>
                <th>Loại</th>
                <th>Ngày gửi</th>
                <th>Trạng thái</th>
                <th>Hình ảnh</th>
                <th>Hành động</th>
              </tr>
            </thead>
            <tbody>
              {filteredNews.map(news => (
                <tr key={news.id}>
                  <td>
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(news.id)}
                      onChange={() => toggleSelect(news.id)}
                    />
                  </td>
                  <td>
                    {editingNews?.id === news.id ? (
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        value={editingNews.title}
                        onChange={(e) => setEditingNews({...editingNews, title: e.target.value})}
                      />
                    ) : (
                      news.title?.length > 15 ? `${news.title.substring(0, 15)}...` : news.title
                    )}
                  </td>
                  <td>
                    {editingNews?.id === news.id ? (
                      <select
                        className="form-select form-select-sm"
                        value={editingNews.category}
                        onChange={(e) => setEditingNews({...editingNews, category: e.target.value})}
                      >
                        {categories.filter(cat => cat !== 'Tất cả').map(cat => (
                          <option key={cat} value={cat}>{cat}</option>
                        ))}
                      </select>
                    ) : (
                      news.category
                    )}
                  </td>
                  <td>
                    {editingNews?.id === news.id ? (
                      <input
                        type="datetime-local"
                        className="form-control form-control-sm"
                        value={editingNews.sendDate ? new Date(editingNews.sendDate).toISOString().slice(0, 16) : ''}
                        onChange={(e) => setEditingNews({...editingNews, sendDate: e.target.value})}
                      />
                    ) : (
                      news.sendDate ? new Date(news.sendDate).toLocaleString('vi-VN') : 'N/A'
                    )}
                  </td>
                  <td>
                    {editingNews?.id === news.id ? (
                      <select
                        className="form-select form-select-sm"
                        value={editingNews.status}
                        onChange={(e) => setEditingNews({...editingNews, status: e.target.value})}
                      >
                        <option value="published">Đã xuất bản</option>
                        <option value="draft">Nháp</option>
                      </select>
                    ) : (
                      news.status === 'published' ? 'Đã xuất bản' : 'Nháp'
                    )}
                  </td>
                  <td>
                    {Array.isArray(news.images) && news.images.length > 0 ? (
                      <img
                        src={news.images[0]}
                        alt="thumbnail"
                        style={{ width: '50px', height: '50px', objectFit: 'cover', borderRadius: '8px', boxShadow: '0 2px 4px rgba(0,0,0,0.1)' }}
                      />
                    ) : (
                      <span style={{ color: '#9ca3af', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <FontAwesomeIcon icon={faImage} />
                        Không có
                      </span>
                    )}
                  </td>
                  <td>
                    {editingNews?.id === news.id ? (
                      <div className="mc-action-buttons">
                        <button onClick={handleSaveEdit} className="mc-btn mc-btn-success mc-btn-sm">
                          <FontAwesomeIcon icon={faEdit} />
                          Lưu
                        </button>
                        <button onClick={handleCancelEdit} className="mc-btn mc-btn-secondary mc-btn-sm">
                          Hủy
                        </button>
                      </div>
                    ) : (
                      <div className="mc-action-buttons">
                        <button onClick={() => handleEdit(news)} className="mc-btn-icon mc-btn-icon-edit" title="Sửa">
                          <FontAwesomeIcon icon={faEdit} />
                        </button>
                        <Link to={`/media-consulting/news/${news.id}`} className="mc-btn-icon mc-btn-icon-view" title="Xem">
                          <FontAwesomeIcon icon={faEye} />
                        </Link>
                        <button onClick={() => handleDelete(news.id)} className="mc-btn-icon mc-btn-icon-delete" title="Xóa">
                          <FontAwesomeIcon icon={faTrash} />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default NewsList;

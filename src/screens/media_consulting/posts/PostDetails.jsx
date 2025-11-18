import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import callApi from '../../../apis/handleApi';
import { toast } from 'react-toastify';

const formatDate = (isoString) => {
  const d = new Date(isoString);
  return d.toLocaleString('vi-VN', { dateStyle: 'long', timeStyle: 'short' });
};

export default function PostDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [post, setPost] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchPost();
  }, [id]);

  const fetchPost = async () => {
    try {
      setLoading(true);
      const response = await callApi(`/posts/${id}`);
      setPost(response);
    } catch (error) {
      console.error('Error fetching post:', error);
      toast.error('Không thể tải bài viết');
      navigate('/media-consulting/posts');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="d-flex justify-content-center align-items-center" style={{ minHeight: '400px' }}>
        <div className="spinner-border" role="status">
          <span className="visually-hidden">Loading...</span>
        </div>
      </div>
    );
  }

  if (!post) {
    return (
      <div className="container">
        <p className="text-center mt-4">Bài viết không tồn tại.</p>
        <div className="text-center">
          <button className="btn btn-primary" onClick={() => navigate('/media-consulting/posts')}>
            Quay lại
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="container">
      <div className="card shadow-sm">
        <div className="card-header bg-primary text-white d-flex justify-content-between align-items-center">
          <h3 className="mb-0">Chi tiết bài viết</h3>
          <button
            className="btn btn-light btn-sm"
            onClick={() => navigate('/media-consulting/posts')}
          >
            &larr; Quay lại
          </button>
        </div>
        <div className="card-body">
          <div className="mb-3">
            <div><strong>Người gửi:</strong> {post.senderName || 'Không rõ'}</div>
            <div><strong>Chủ đề:</strong> {post.topic || 'Chưa chọn'}</div>
            <div><strong>Ngày đăng:</strong> {post.createdAt ? formatDate(post.createdAt) : 'Không rõ'}</div>
            <div><strong>Trạng thái:</strong> {post.status === 'approved' ? 'Đã duyệt' : 'Chờ duyệt'}</div>
          </div>

          <h1 className="mb-3">{post.title}</h1>

          <div className="mb-3" style={{ whiteSpace: 'pre-wrap' }}>{post.content}</div>

          {post.imageUrl && (
            <img
              src={post.imageUrl}
              alt={post.title}
              className="img-fluid rounded"
              style={{ maxWidth: '500px', maxHeight: '400px', objectFit: 'contain' }}
            />
          )}
        </div>
      </div>
    </div>
  );
}


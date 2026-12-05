import { API_BASE_URL as API_ORIGIN } from '../config/api';
import MediaImage from '../Components/MediaImage';
import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarDays, MapPin, Phone, RefreshCw } from 'lucide-react'
import { Link } from 'react-router-dom'
import AccountPage from '../Components/Editorial/AccountPage'

import axios from 'axios'
import { useAuth } from '../AuthGuard/authGuard'
import './MyBookings.css'
import { addBookingToCart } from '../Components/OrderManagement/cartItems'

const MyBookings = () => {

  const [bookings, setBookings] = useState([])  
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const currency = process.env.REACT_APP_CURRENCY || 'LKR'
  const navigate = useNavigate()
  const { isAuthenticated, getToken, currentUser } = useAuth()

  const fetchMyBookings = async () => {
    try {
      setLoading(true);
      setError(null);
      
      if (!isAuthenticated()) {
        setError('Please log in to view your bookings');
        setLoading(false);
        return;
      }

      const BASE_URL = API_ORIGIN;
      const token = getToken();
      
      const { data } = await axios.get(`${BASE_URL}/api/booking/user`, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      });
      
      if (data?.success) {
        setBookings(data.bookings);
      } else {
        setError('Failed to fetch bookings');
      }
    } catch (err) {
      console.error('Error fetching bookings:', err);
      setError(`Error loading bookings: ${err.response?.data?.message || err.message}`);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchMyBookings()
  }, [isAuthenticated, currentUser])

  // Refresh data when page becomes visible
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (!document.hidden && isAuthenticated()) {
        fetchMyBookings()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [isAuthenticated]);

  return <AccountPage className="my-bookings-page" title="My bookings." description="Your next occasion, all arranged. Manage your rentals and collection details here." actions={<button type="button" onClick={fetchMyBookings} disabled={loading}><RefreshCw size={15} /> {loading ? 'Refreshing…' : 'Refresh bookings'}</button>}>
    <div className="account-list-heading"><span>Your rental collection</span><span>{loading ? 'Loading' : `${bookings.length} ${bookings.length === 1 ? 'booking' : 'bookings'}`}</span></div>
    {loading && <p className="account-state" role="status">Loading your bookings...</p>}
    {error && <p className="account-feedback" role="alert">{error}</p>}
    {!loading && !error && bookings.length === 0 && <section className="account-state"><h2>Your next occasion awaits.</h2><p>No bookings found. Book an outfit to see it here!</p><Link className="account-button" to="/outfits">Explore rental outfits</Link></section>}
    <div className="rental-bookings">
      {bookings.map((booking, index) => {
        const name = booking.outfit ? `${booking.outfit.brand} ${booking.outfit.model}` : 'Unavailable outfit';
        return <article key={booking._id} className="rental-booking" aria-label={name}>
          <div className="rental-booking-image"><MediaImage src={booking.outfit?.image} alt={name} /></div>
          <div className="rental-booking-details">
            <div className="rental-booking-heading"><span className="ed-kicker">Booking #{String(index + 1).padStart(2, '0')}</span><span className={`rental-booking-status rental-booking-status--${booking.status}`}>{booking.status}</span></div>
            <h2>{name}</h2><p className="rental-booking-category">{booking.outfit?.category || 'Outfit'}</p>
            <dl className="rental-booking-facts">
              <div><CalendarDays size={16} aria-hidden="true" /><div><dt>Rental period</dt><dd>{String(booking.reservationDate || '').split('T')[0]} to {String(booking.returnDate || '').split('T')[0]}</dd></div></div>
              <div><MapPin size={16} aria-hidden="true" /><div><dt>Pickup location</dt><dd>{booking.outfit?.location || 'Unavailable'}</dd></div></div>
              <div><Phone size={16} aria-hidden="true" /><div><dt>Contact</dt><dd>{booking.phone}<br />{booking.email}</dd></div></div>
            </dl>
          </div>
          <div className="rental-booking-summary">
            <span className="ed-kicker">Total price</span><strong>{currency} {booking.collectionAmount ?? booking.price}</strong><p>Booked on {String(booking.createdAt || '').split('T')[0]}</p>
            <div className="rental-booking-actions">
              {booking.status === 'confirmed' && !['pending', 'paid'].includes(booking.paymentStatus) && <>
                <button type="button" onClick={() => {
                  try { addBookingToCart(booking); navigate('/orderManagement'); }
                  catch (failure) { alert(failure.message || 'The booking could not be added to your cart.'); }
                }}>Add booking to cart</button>
                <button type="button" className="account-button--outline" onClick={() => {
                  sessionStorage.setItem('directPurchase', JSON.stringify({ type: 'booking', id: booking._id, bookingId: booking._id, quantity: 1 }));
                  navigate('/paymentManagement');
                }}>Checkout</button>
              </>}
              {booking.paymentStatus === 'pending' && <p className="rental-payment-note">{booking.paymentMethod === 'payhere' ? 'Awaiting PayHere confirmation' : 'Cash due on collection'}</p>}
              {booking.paymentStatus === 'pending' && booking.paymentMethod === 'payhere' && booking.paymentId && <button type="button" onClick={() => navigate('/paymentManagement?paymentId=' + encodeURIComponent(booking.paymentId))}>Resume payment</button>}
              {booking.paymentStatus === 'paid' && <p className="rental-payment-note">{booking.paymentMethod === 'payhere' ? 'PayHere payment received' : 'Cash payment received'}</p>}
              {booking.paymentId && <Link className="account-button account-button--outline" to="/deliveries">View collection tracking</Link>}
              {booking.status === 'pending' && <button type="button" onClick={() => navigate(`/edit-booking/${booking._id}`)}>Edit booking</button>}
              {booking.status === 'pending' && !['pending', 'paid'].includes(booking.paymentStatus) && <button type="button" className="account-button--danger" onClick={async () => {
                if (!window.confirm('Are you sure you want to remove this booking?')) return;
                try {
                  const { data } = await axios.delete(`${API_ORIGIN}/api/booking/${booking._id}`, { headers: { Authorization: `Bearer ${getToken()}` } });
                  if (data?.success) { alert('Booking removed successfully'); fetchMyBookings(); }
                  else alert(data?.message || 'Failed to remove booking');
                } catch (err) { console.error(err); alert('Error removing booking'); }
              }}>Remove booking</button>}
            </div>
          </div>
        </article>;
      })}
    </div>
  </AccountPage>;
}

export default MyBookings

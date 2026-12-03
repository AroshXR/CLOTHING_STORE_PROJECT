import { API_BASE_URL as API_ORIGIN } from '../../config/api';
import MediaImage from '../../Components/MediaImage';
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import Title from '../../Components/pasindu/owner/Title';
import { assets } from '../../assets/assets';
import { useAuth } from '../../AuthGuard/authGuard';
import './AddOutfit.css';

const emptyOutfit = () => ({ brand: '', model: '', condition: '', pricePerDay: 0, category: '', size: '', color: '', material: '', location: '', description: '' });
const categories = ['Party Dresses & Suits', 'Evening Gowns', 'Cocktail Dresses', 'Wedding & Bridal Wear', "Men's Tuxedos & Suits", 'Mini Dresses', 'Maxi Dresses', 'Top', 'Skirt & Top'];
const sizes = ['Small (UK8)', 'Medium (UK10)', 'Large (UK12)', 'XL (UK14)'];
const colors = ['Black', 'White', 'Red', 'Royal Blue', 'Emerald Green', 'Olive Green', 'Gold', 'Silver', 'Pink', 'Burgundy', 'Champagne', 'Purple', 'Other'];
const locations = ['Colombo', 'Gampaha', 'Kadawatha', 'Rajagiriya'];

function ImageUpload({ id, label, file, onChange }) {
  const [preview, setPreview] = useState('');
  useEffect(() => {
    if (!file) { setPreview(''); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <label className="outfit-image-upload" htmlFor={id}>
    <MediaImage src={preview || assets.upload_icon} alt={file ? label + ' preview' : ''} />
    <span>{label}</span>
    <input type="file" id={id} accept="image/*" onChange={event => onChange(event.target.files[0] || null)} />
  </label>;
}

export default function AddOutfit() {
  const currency = process.env.REACT_APP_CURRENCY || 'LKR';
  const { getToken } = useAuth();
  const [mainImage, setMainImage] = useState(null), [additionalImages, setAdditionalImages] = useState([]);
  const [outfit, setOutfit] = useState(emptyOutfit);
  const change = event => setOutfit(previous => ({ ...previous, [event.target.name]: event.target.value }));

  const onSubmitHandler = async event => {
    event.preventDefault();
    const formElement = event.currentTarget;
    try {
      if (!mainImage) { alert('Please select a main image'); return; }
      const form = new FormData();
      form.append('mainImage', mainImage);
      additionalImages.forEach(image => { if (image) form.append('additionalImages', image); });
      form.append('outfitData', JSON.stringify(outfit));
      const { data } = await axios.post(`${API_ORIGIN}/api/owner/add-outfit`, form, {
        headers: { 'Content-Type': 'multipart/form-data', Authorization: `Bearer ${getToken()}` }
      });
      if (data?.success) {
        alert('Outfit Added');
        setMainImage(null); setAdditionalImages([]); setOutfit(emptyOutfit());
        formElement.reset();
      } else alert(data?.message || 'Failed to add outfit');
    } catch (err) {
      console.error(err); alert('Error adding outfit');
    }
  };

  return <div className="owner-add-outfit">
    <Title title="Add new Outfit" subTitle="Fill in the details to list a new outfit for booking, including pricing, availability, and outfit specifications." />
    <form onSubmit={onSubmitHandler} className="outfit-form">
      <section className="outfit-form-section" aria-labelledby="outfit-images-title">
        <div className="outfit-form-heading"><h2 id="outfit-images-title">Outfit images</h2><p>Add a main picture and up to three additional views.</p></div>
        <div className="outfit-image-grid">
          <ImageUpload id="main-outfit-image" label="Main image (required)" file={mainImage} onChange={setMainImage} />
          {[0, 1, 2].map(index => <ImageUpload key={index} id={`additional-image-${index}`} label={`Additional image ${index + 1} (optional)`} file={additionalImages[index]} onChange={file => setAdditionalImages(previous => { const images = [...previous]; images[index] = file; return images; })} />)}
        </div>
      </section>
      <section className="outfit-form-section" aria-labelledby="outfit-details-title">
        <div className="outfit-form-heading"><h2 id="outfit-details-title">Outfit details</h2><p>Describe the outfit and set its daily rental price.</p></div>
        <div className="outfit-form-grid outfit-form-grid--two">
          <label>Brand<input name="brand" type="text" placeholder="e.g. Chanel" required value={outfit.brand} onChange={change} /></label>
          <label>Model<input name="model" type="text" placeholder="e.g. Evening gown" required value={outfit.model} onChange={change} /></label>
        </div>
        <div className="outfit-form-grid">
          <label>Condition<input name="condition" type="text" placeholder="e.g. New, gently used" required value={outfit.condition} onChange={change} /></label>
          <label>Daily Price ({currency})<input name="pricePerDay" type="number" placeholder="100" required value={outfit.pricePerDay} onChange={change} /></label>
          <label>Category<select name="category" value={outfit.category} onChange={change}><option value="">Select a category</option>{categories.map(value => <option key={value} value={value}>{value}</option>)}</select></label>
        </div>
        <div className="outfit-form-grid">
          <label>Size<select name="size" value={outfit.size} onChange={change}><option value="">Select a size</option>{sizes.map(value => <option key={value} value={value}>{value}</option>)}</select></label>
          <label>Color<select name="color" value={outfit.color} onChange={change}><option value="">Select a color</option>{colors.map(value => <option key={value} value={value}>{value}</option>)}</select></label>
          <label>Material<input name="material" type="text" placeholder="e.g. Satin, silk" required value={outfit.material} onChange={change} /></label>
        </div>
        <label>Location<select name="location" value={outfit.location} onChange={change}><option value="">Select a location</option>{locations.map(value => <option key={value} value={value}>{value}</option>)}</select></label>
        <label>Description<textarea name="description" rows={5} placeholder="Describe the outfit, fit and details" required value={outfit.description} onChange={change} /></label>
      </section>
      <div className="outfit-form-actions"><button type="submit">List Your Outfit</button></div>
    </form>
  </div>;
}

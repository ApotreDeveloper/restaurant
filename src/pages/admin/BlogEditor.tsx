
import React, { useState, useEffect, useRef, useCallback } from 'react';
import ReactQuill from 'react-quill';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { 
  ArrowLeft, 
  Save, 
  Eye, 
  Calendar, 
  Image as ImageIcon, 
  AlertCircle, 
  Trash2, 
  Clock,
  CheckCircle,
  ExternalLink,
  ChevronLeft
} from 'lucide-react';
import { 
  BlogPost, 
  createBlogPost, 
  updateBlogPost, 
  getBlogPost,
  deleteBlogPost,
  generateSlug, 
  checkSlugUniqueness,
  uploadBlogImage
} from '../../services/api/blog';
import Button from '../../components/shared/Button';
import Input from '../../components/shared/Input';
import LoadingSpinner from '../../components/shared/LoadingSpinner';
import ConfirmDialog from '../../components/admin/ConfirmDialog';
import { useToast } from '../../contexts/ToastContext';
import { useAuthStore } from '../../stores/useAuthStore';
import { cn } from '../../utils/cn';

// --- Schema Validation ---
const schema = z.object({
  title: z.string().min(5, "Le titre est trop court"),
  slug: z.string().min(3, "Le slug est requis").regex(/^[a-z0-9-]+$/, "Format invalide (minuscules et tirets uniquement)"),
  excerpt: z.string().max(300, "Maximum 300 caractères").optional(),
  category: z.string().min(1, "Catégorie requise"),
  status: z.enum(['draft', 'published']),
  published_at: z.string().nullable().optional(),
  image: z.string().url("URL d'image invalide").optional().or(z.literal('')),
});

type FormData = z.infer<typeof schema>;

const CATEGORIES = ['Menu', 'Vins', 'Événements', 'Cuisine', 'Coulisses', 'Actualités'];

const BlogEditor: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { showSuccess, showError } = useToast();
  
  const [loading, setLoading] = useState(true);
  const [content, setContent] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<Date | null>(null);
  const [slugError, setSlugError] = useState<string | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [postData, setPostData] = useState<BlogPost | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);

  const quillRef = useRef<ReactQuill>(null);

  const { register, handleSubmit, watch, setValue, formState: { errors, isDirty }, getValues } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: '',
      slug: '',
      excerpt: '',
      category: 'Cuisine',
      status: 'draft',
      published_at: null,
      image: ''
    }
  });

  const title = watch('title');
  const slug = watch('slug');
  const status = watch('status');
  const featuredImage = watch('image');

  // --- Load Data (Edit Mode) ---
  useEffect(() => {
    if (id) {
      const fetchPost = async () => {
        try {
          const post = await getBlogPost(id);
          if (post) {
            setPostData(post);
            setValue('title', post.title);
            setValue('slug', post.slug);
            setValue('excerpt', post.excerpt);
            setValue('category', post.category);
            setValue('status', post.status);
            setValue('published_at', post.published_at ? new Date(post.published_at).toISOString().slice(0, 16) : null);
            setValue('image', post.image);
            setContent(post.content);
          } else {
            showError("Article introuvable");
            navigate('/admin/blog');
          }
        } catch (err) {
          console.error(err);
          showError("Erreur lors du chargement de l'article");
        } finally {
          setLoading(false);
        }
      };
      fetchPost();
    } else {
      setLoading(false);
    }
  }, [id, navigate, setValue, showError]);

  // --- Auto-generate slug ---
  useEffect(() => {
    if (!id && title && !isDirty) {
      const generated = generateSlug(title);
      setValue('slug', generated, { shouldValidate: true });
    }
  }, [title, id, isDirty, setValue]);

  // --- Check slug uniqueness ---
  useEffect(() => {
    const checkSlug = async () => {
      if (slug && slug !== postData?.slug) {
        const isUnique = await checkSlugUniqueness(slug, id);
        setSlugError(isUnique ? null : "Ce slug est déjà utilisé");
      } else {
        setSlugError(null);
      }
    };
    const timer = setTimeout(checkSlug, 500);
    return () => clearTimeout(timer);
  }, [slug, id, postData?.slug]);

  // --- Auto-save ---
  useEffect(() => {
    if (!id) return; // Don't autosave purely new posts to avoid clutter
    
    const timer = setInterval(() => {
      if (isDirty || content !== postData?.content) {
        handleSilentSave();
      }
    }, 30000); 
    
    return () => clearInterval(timer);
  }, [isDirty, content, postData, id]);

  const handleSilentSave = async () => {
    if (!id || isSaving) return;
    
    // We don't block UI for silent save, just update timestamp
    try {
        const currentData = getValues();
        const payload = {
            ...currentData,
            content,
            // Keep existing dates for silent save
        };
        // Don't await strictly to avoid blocking, but track success
        updateBlogPost(id, payload).then(() => {
            setLastSaved(new Date());
        });
    } catch (e) {
        console.warn("Autosave failed", e);
    }
  };

  // --- Image Handling (Editor) ---
  const imageHandler = useCallback(() => {
    const input = document.createElement('input');
    input.setAttribute('type', 'file');
    input.setAttribute('accept', 'image/*');
    input.click();

    input.onchange = async () => {
      const file = input.files?.[0];
      if (file) {
        try {
          const url = await uploadBlogImage(file);
          const quill = quillRef.current?.getEditor();
          const range = quill?.getSelection();
          if (quill && range) {
            quill.insertEmbed(range.index, 'image', url);
          }
        } catch (error) {
          console.error('Image upload failed', error);
          showError("Erreur lors de l'upload de l'image");
        }
      }
    };
  }, [showError]);

  // --- Form Submission ---
  const onFormSubmit = async (data: FormData) => {
    if (slugError) return;
    
    // Content Validation
    const wordCount = content.replace(/<[^>]*>/g, '').split(/\s+/).length;
    if (data.status === 'published' && wordCount < 50) {
       if(!window.confirm("L'article semble très court (moins de 50 mots). Voulez-vous vraiment le publier ?")) {
          return;
       }
    }

    setIsSaving(true);
    
    try {
      const payload = {
        ...data,
        content,
        // If publishing, ensure date is set. If switching back to draft, clear date logic handled by API usually, but let's be explicit
        published_at: data.status === 'published' 
          ? (data.published_at || new Date().toISOString()) 
          : null
      };

      if (id) {
        await updateBlogPost(id, payload);
        showSuccess("Article mis à jour");
        setLastSaved(new Date());
        // Refresh local data state
        setPostData({ ...postData!, ...payload, id } as BlogPost);
      } else {
        const newPost = await createBlogPost(payload);
        showSuccess("Article créé avec succès");
        navigate(`/admin/blog/edit/${newPost.id}`, { replace: true });
      }
    } catch (error) {
      console.error(error);
      showError("Erreur lors de la sauvegarde");
    } finally {
      setIsSaving(false);
    }
  };

  const handleFeaturedImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      try {
        const url = await uploadBlogImage(e.target.files[0]);
        setValue('image', url, { shouldDirty: true, shouldValidate: true });
      } catch (err) {
        showError("Erreur upload image");
      }
    }
  };

  const generateExcerpt = () => {
    const text = quillRef.current?.getEditor().getText() || "";
    const generated = text.slice(0, 197).trim() + '...';
    setValue('excerpt', generated, { shouldDirty: true });
  };

  const handleDelete = async () => {
    if (!id) return;
    try {
      await deleteBlogPost(id);
      showSuccess("Article supprimé");
      navigate('/admin/blog');
    } catch (err) {
      showError("Erreur lors de la suppression");
    }
  };

  // --- Quill Modules ---
  const quillModules = {
    toolbar: {
      container: [
        [{ 'header': [2, 3, 4, false] }],
        ['bold', 'italic', 'underline', 'strike', 'blockquote'],
        [{ 'list': 'ordered'}, { 'list': 'bullet' }],
        ['link', 'image', 'code-block'],
        ['clean']
      ],
      handlers: {
        image: imageHandler
      }
    }
  };

  if (loading) return <div className="h-screen flex items-center justify-center"><LoadingSpinner size="lg" /></div>;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      
      {/* Header */}
      <header className="bg-white border-b border-slate-200 h-16 sticky top-0 z-30 px-6 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-4">
          <Link to="/admin/blog" className="text-slate-500 hover:text-slate-800 p-2 rounded-full hover:bg-slate-100 transition-colors">
            <ArrowLeft size={20} />
          </Link>
          <div>
            <h1 className="text-lg font-bold text-slate-800 leading-none">
              {id ? "Modifier l'article" : "Nouvel article"}
            </h1>
            <p className="text-xs text-slate-500 mt-1 flex items-center gap-2">
              {status === 'published' ? <span className="text-green-600 flex items-center gap-1"><CheckCircle size={10}/> Publié</span> : <span className="text-yellow-600 flex items-center gap-1"><Clock size={10}/> Brouillon</span>}
              {lastSaved && <span>• Sauvegardé à {lastSaved.toLocaleTimeString()}</span>}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Button 
            variant="ghost" 
            onClick={() => setIsPreviewOpen(true)}
            leftIcon={<Eye size={16}/>}
            className="hidden sm:flex"
          >
            Aperçu
          </Button>
          
          <div className="h-6 w-px bg-slate-200 hidden sm:block"></div>

          <Button 
            variant="secondary" 
            onClick={() => { setValue('status', 'draft'); handleSubmit(onFormSubmit)(); }}
            isLoading={isSaving}
            className="hidden sm:flex"
          >
            Enregistrer brouillon
          </Button>
          
          <Button 
            onClick={() => { setValue('status', 'published'); handleSubmit(onFormSubmit)(); }}
            isLoading={isSaving}
            leftIcon={<Save size={16}/>}
          >
            {status === 'published' ? 'Mettre à jour' : 'Publier'}
          </Button>
        </div>
      </header>

      <div className="flex-grow flex flex-col lg:flex-row overflow-hidden">
        
        {/* Main Editor */}
        <main className="flex-grow overflow-y-auto p-6 lg:p-8">
          <div className="max-w-4xl mx-auto space-y-6">
            
            {/* Title & Slug */}
            <div className="space-y-4">
              <input
                {...register('title')}
                placeholder="Titre de l'article"
                className="w-full text-3xl md:text-4xl font-serif font-bold text-slate-800 placeholder:text-slate-300 border-none focus:ring-0 bg-transparent p-0"
              />
              
              <div className="flex items-center gap-2 text-sm text-slate-500 bg-white p-2 rounded border border-slate-200 w-fit max-w-full">
                <span className="shrink-0 text-slate-400">/blog/</span>
                <input
                  {...register('slug')}
                  className={cn(
                    "bg-transparent border-none p-0 text-sm font-mono focus:ring-0 text-slate-600 min-w-[200px]",
                    (errors.slug || slugError) && "text-red-600"
                  )}
                  placeholder="slug-de-l-article"
                />
                {(errors.slug || slugError) && (
                  <AlertCircle size={14} className="text-red-500 shrink-0" title={errors.slug?.message || slugError || ''} />
                )}
              </div>
            </div>

            {/* Rich Text Editor */}
            <div className="bg-white rounded-lg border border-slate-200 shadow-sm overflow-hidden min-h-[500px] flex flex-col">
              <ReactQuill 
                ref={quillRef}
                theme="snow"
                value={content}
                onChange={setContent}
                modules={quillModules}
                className="flex-grow flex flex-col"
                placeholder="Rédigez votre histoire..."
              />
            </div>

          </div>
        </main>

        {/* Sidebar */}
        <aside className="w-full lg:w-80 bg-white border-l border-slate-200 overflow-y-auto p-6 space-y-6 shrink-0 z-20">
          
          {/* Status Card */}
          <div className="space-y-4">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Publication</h3>
            
            <div className="bg-slate-50 p-4 rounded-lg border border-slate-100 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Statut</label>
                <select 
                  {...register('status')}
                  className="w-full bg-white border-slate-200 rounded text-sm focus:ring-primary focus:border-primary"
                >
                  <option value="draft">Brouillon</option>
                  <option value="published">Publié</option>
                </select>
              </div>

              {status === 'published' && (
                <div className="animate-in fade-in slide-in-from-top-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">Date de publication</label>
                  <input 
                    type="datetime-local"
                    {...register('published_at')}
                    className="w-full bg-white border-slate-200 rounded text-sm focus:ring-primary focus:border-primary"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Catégorie</label>
                <select 
                  {...register('category')}
                  className="w-full bg-white border-slate-200 rounded text-sm focus:ring-primary focus:border-primary"
                >
                  {CATEGORIES.map(cat => <option key={cat} value={cat}>{cat}</option>)}
                </select>
              </div>
            </div>
          </div>

          <div className="h-px bg-slate-100"></div>

          {/* Featured Image */}
          <div className="space-y-4">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Image mise en avant</h3>
            
            <div className="aspect-video bg-slate-50 rounded-lg overflow-hidden border-2 border-dashed border-slate-300 relative group hover:border-primary transition-colors">
              {featuredImage ? (
                <>
                  <img src={featuredImage} alt="Featured" className="w-full h-full object-cover" />
                  <button 
                    type="button"
                    onClick={() => setValue('image', '', { shouldDirty: true })}
                    className="absolute top-2 right-2 bg-red-500 text-white p-1.5 rounded-full opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-600"
                  >
                    <Trash2 size={14} />
                  </button>
                </>
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-400">
                  <ImageIcon size={32} className="mb-2" />
                  <span className="text-xs">Ajouter une image</span>
                </div>
              )}
              <input 
                type="file" 
                accept="image/*"
                onChange={handleFeaturedImageUpload}
                className="absolute inset-0 opacity-0 cursor-pointer"
              />
            </div>
            <p className="text-[10px] text-slate-400 text-center">Format recommandé : 1200x630px</p>
          </div>

          <div className="h-px bg-slate-100"></div>

          {/* Excerpt */}
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Extrait</h3>
              <span className="text-[10px] text-slate-400">{watch('excerpt')?.length || 0}/300</span>
            </div>
            <textarea 
              {...register('excerpt')}
              rows={4}
              maxLength={300}
              className="w-full bg-slate-50 border-slate-200 rounded text-sm focus:ring-primary focus:border-primary resize-none p-3"
              placeholder="Un court résumé..."
            />
            <button 
              type="button"
              onClick={generateExcerpt}
              className="text-xs text-primary font-bold hover:underline w-full text-right"
            >
              Générer depuis le contenu
            </button>
          </div>

          <div className="h-px bg-slate-100"></div>

          {/* Meta Info */}
          <div className="text-xs text-slate-400 space-y-2">
            <p>Auteur: <span className="text-slate-600 font-medium">{user?.email || 'Admin'}</span></p>
            {postData?.created_at && <p>Créé le: {new Date(postData.created_at).toLocaleDateString()}</p>}
            {postData?.updated_at && <p>Modifié le: {new Date(postData.updated_at).toLocaleDateString()}</p>}
          </div>

          {/* Delete Button */}
          {id && (
            <div className="pt-6">
              <button 
                type="button"
                onClick={() => setIsDeleteModalOpen(true)}
                className="w-full py-2 border border-red-200 text-red-600 rounded hover:bg-red-50 text-sm font-bold transition-colors flex items-center justify-center gap-2"
              >
                <Trash2 size={16} /> Supprimer l'article
              </button>
            </div>
          )}

        </aside>
      </div>

      {/* Delete Confirmation Modal */}
      <ConfirmDialog 
        isOpen={isDeleteModalOpen}
        title="Supprimer l'article ?"
        message="Cette action est irréversible. L'article sera retiré du blog et de l'administration."
        confirmText="Supprimer définitivement"
        onConfirm={handleDelete}
        onCancel={() => setIsDeleteModalOpen(false)}
        variant="danger"
        requireCheckbox
      />

      {/* Preview Modal */}
      {isPreviewOpen && (
         <div className="fixed inset-0 z-[60] bg-white flex flex-col">
            <div className="h-14 border-b flex items-center justify-between px-6 bg-slate-50">
               <span className="font-bold text-slate-500 uppercase tracking-widest text-xs">Mode Aperçu</span>
               <button onClick={() => setIsPreviewOpen(false)} className="p-2 hover:bg-slate-200 rounded-full">
                  <ArrowLeft size={20} />
               </button>
            </div>
            <div className="flex-grow overflow-y-auto bg-white">
               <div className="max-w-3xl mx-auto py-12 px-4">
                  {featuredImage && (
                     <div className="mb-8 rounded-xl overflow-hidden shadow-lg h-64 md:h-96">
                        <img src={featuredImage} className="w-full h-full object-cover" alt="" />
                     </div>
                  )}
                  <div className="mb-6">
                     <h1 className="font-serif text-4xl md:text-5xl font-bold text-secondary mb-4">{title || "Sans titre"}</h1>
                     <div className="flex items-center gap-4 text-xs text-slate-500 uppercase tracking-widest">
                        <span>{new Date().toLocaleDateString()}</span>
                        <span>•</span>
                        <span>{watch('category')}</span>
                     </div>
                  </div>
                  <div className="prose prose-lg max-w-none" dangerouslySetInnerHTML={{ __html: content || "<p>Commencez à écrire...</p>" }}></div>
               </div>
            </div>
         </div>
      )}

    </div>
  );
};

export default BlogEditor;

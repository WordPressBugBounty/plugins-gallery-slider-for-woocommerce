import { __ } from '@wordpress/i18n';
import { useEffect, useRef, useState } from '@wordpress/element';

/**
 * Sample clip for a product without its own (simulated playback). It starts
 * at 0:14 of 0:42, as in the design's preview, so the Progress and Track
 * colors both show while they are edited.
 *
 * @return {Array} Clips.
 */
const sampleClips = () => [
	{
		title: __( "Designer's note", 'gallery-slider-for-woocommerce' ),
		duration: 42,
		start: 14,
	},
];

/**
 * Add the player's files (`public/{js,css}/product-audio.min.*`) to the
 * framed page, once per page. The frame doesn't load them itself, so they
 * are fetched only while Product Audio is on.
 *
 * @param {Document} doc    Framed page.
 * @param {Object}   assets `{ script, style }` URLs (REST `audio.assets`).
 * @param {Function} onLoad Called when the player is ready.
 * @return {Function|undefined} Cleanup.
 */
const loadPlayer = ( doc, assets, onLoad ) => {
	if ( doc.defaultView.WcgsAudioPlayer ) {
		onLoad();
		return undefined;
	}
	if ( ! assets.script ) {
		return undefined;
	}
	if ( assets.style && ! doc.getElementById( 'wcgs-product-audio-css' ) ) {
		const link = doc.createElement( 'link' );
		link.id = 'wcgs-product-audio-css';
		link.rel = 'stylesheet';
		link.href = assets.style;
		doc.head.appendChild( link );
	}
	let script = doc.getElementById( 'wcgs-product-audio-js' );
	if ( ! script ) {
		script = doc.createElement( 'script' );
		script.id = 'wcgs-product-audio-js';
		script.src = assets.script;
		doc.body.appendChild( script );
	}
	script.addEventListener( 'load', onLoad );
	return () => script.removeEventListener( 'load', onLoad );
};

/**
 * The Product Audio player of the unsaved settings on the framed product
 * page, run by the store's own player (public/js/product-audio.js, added to
 * the frame by loadPlayer() once Product Audio is on; the frame prints an
 * empty slot at every summary placement).
 *
 * Below the gallery the player is a child of the mounted `#wpgs-gallery`,
 * so it mounts again with each gallery mount (`galleryKey`). A change of
 * placement mounts it again; any other audio edit updates the mounted
 * player in place, so a playing clip keeps playing.
 *
 * @param {Object} props
 * @param {Object} props.frame      The framed page (`doc`).
 * @param {Object} props.data       REST preview data (`audio`: clips, i18n, anchors, assets; `product.image`: the cover).
 * @param {Object} props.settings   Product Audio settings (buildPreview()'s `audio`).
 * @param {string} props.galleryKey Key of the gallery mount.
 */
const AudioMount = ( { frame, data, settings, galleryKey } ) => {
	const mounted = useRef( null );
	const audio = data.audio || {};
	const hasClips = Array.isArray( audio.clips ) && audio.clips.length > 0;
	const isOn = !! settings.product_audio && '' !== settings.product_audio;
	const placement = settings.audio_placement || 'below_gallery';
	// The framed page whose player files have loaded.
	const [ loadedDoc, setLoadedDoc ] = useState( null );
	const isLoaded = !! frame.doc && loadedDoc === frame.doc;

	useEffect( () => {
		const doc = frame.doc;
		if ( ! isOn || ! doc || ! doc.defaultView || isLoaded ) {
			return undefined;
		}
		return loadPlayer( doc, audio.assets || {}, () => setLoadedDoc( doc ) );
		// Loaded once per framed page, when Product Audio is turned on.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [ frame, isOn, isLoaded ] );

	// Same mount: the gallery, the placement and the clips are unchanged.
	const mountKey = [
		galleryKey,
		isOn,
		isLoaded,
		placement,
		hasClips ? JSON.stringify( audio.clips ) : 'sample',
	].join( '\n' );
	const settingsKey = JSON.stringify( settings );

	useEffect( () => {
		const win = frame.doc.defaultView;
		if ( ! isOn || ! isLoaded || ! win || ! win.WcgsAudioPlayer ) {
			return undefined;
		}
		mounted.current = win.WcgsAudioPlayer.mountProduct( {
			clips: hasClips ? audio.clips : sampleClips(),
			demo: ! hasClips,
			settings,
			productImage: data.product?.image || '',
			i18n: audio.i18n,
			anchors: audio.anchors,
		} );
		return () => {
			if ( mounted.current ) {
				mounted.current.destroy();
				mounted.current = null;
			}
		};
		// Mounted again only when mountKey changes; settings update in place below.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [ frame, mountKey ] );

	useEffect( () => {
		if ( mounted.current ) {
			mounted.current.player.update( { settings } );
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [ settingsKey ] );

	return null;
};

export default AudioMount;

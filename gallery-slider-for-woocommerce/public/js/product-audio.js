/**
 * Reno Product Gallery: Product Audio.
 *
 * Every Product Audio script in one file, loaded on the store, in the
 * dashboard's live preview frame and on the product edit screen:
 *
 * 1. The player (window.WcgsAudioPlayer).
 * 2. The Product Audio box on the product edit screen (runs only where
 *    `.wcgs-audio-box` is printed).
 *
 * ---------------------------------------------------------------------
 * 1. Player
 * ---------------------------------------------------------------------
 *
 * One renderer for the storefront and the dashboard's live preview (which
 * loads this file into its frame): the Card player of the design (cover,
 * title, play button, seek bar and time) for the product's clip, below the
 * gallery or in the product summary.
 *
 *   const player = window.WcgsAudioPlayer.mount( element, {
 *       settings,     // Product Audio settings: stored ("1"/"") or panel (booleans) shape.
 *       clips,        // [ { title, src, duration } ]: the first one plays.
 *       productImage, // Cover URL.
 *       i18n,         // Translated strings (wcgs_audio.i18n).
 *       demo,         // Simulated playback without an audio file (preview).
 *   } );
 *   player.update( { settings } );
 *   player.destroy();
 *
 * Clip text is set with textContent and URLs as attributes: never as HTML.
 *
 * @since 4.1.0
 */
( function ( window, document ) {
	'use strict';

	const SVG_NS = 'http://www.w3.org/2000/svg';

	// 24×24 icon paths (stroked unless the name ends in "Fill").
	const ICONS = {
		speaker: [ [ 'M11 5 6 9H3v6h3l5 4z', true ], [ 'M15.5 8.5a5 5 0 0 1 0 7' ], [ 'M18.5 5.5a9 9 0 0 1 0 13' ] ],
		headphones: [ [ 'M4 15v-3a8 8 0 0 1 16 0v3' ], [ 'M3 14h4.5v7H3z' ], [ 'M16.5 14H21v7h-4.5z' ] ],
		music: [ [ 'M9 18V5l11-2v13' ], [ 'M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0z' ], [ 'M20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z' ] ],
		mic: [ [ 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z' ], [ 'M5 11a7 7 0 0 0 14 0' ], [ 'M12 18v3' ] ],
		pause: [ [ 'M6 5h4v14H6zM14 5h4v14h-4z', true, true ] ],
	};

	// Play button and glyph sizes of the Card (the design's 18px icon).
	const ICON_SIZE = 18;

	/* ---------- Small helpers ---------- */

	const isOn = ( value, fallback ) => {
		if ( undefined === value || null === value ) {
			return fallback;
		}
		return true === value || 1 === value || '1' === value || 'true' === value;
	};
	const num = ( value, fallback ) => {
		const n = parseFloat( value );
		return isFinite( n ) ? n : fallback;
	};
	const clamp = ( n, min, max ) => Math.min( max, Math.max( min, n ) );
	const str = ( value, fallback ) => ( 'string' === typeof value && '' !== value.trim() ? value.trim() : fallback );
	const pick = ( value, options, fallback ) => ( -1 !== options.indexOf( value ) ? value : fallback );
	const fmt = ( seconds ) => {
		const s = Math.max( 0, Math.floor( seconds || 0 ) );
		return Math.floor( s / 60 ) + ':' + String( s % 60 ).padStart( 2, '0' );
	};
	const sprintf = ( format, ...args ) => {
		let index = 0;
		return String( format ).replace( /%(?:(\d+)\$)?[sd]/g, ( match, position ) => {
			const value = position ? args[ position - 1 ] : args[ index++ ];
			return undefined === value ? '' : String( value );
		} );
	};

	/**
	 * Make an element.
	 *
	 * @param {string} tag   Tag name.
	 * @param {string} cls   Class names.
	 * @param {Object} attrs Attributes (`text` sets textContent).
	 * @param {Array}  kids  Children (falsy ones are skipped).
	 * @return {HTMLElement} Element.
	 */
	const el = ( tag, cls, attrs, kids ) => {
		const node = document.createElement( tag );
		if ( cls ) {
			node.className = cls;
		}
		Object.keys( attrs || {} ).forEach( ( key ) => {
			const value = attrs[ key ];
			if ( undefined === value || null === value || false === value ) {
				return;
			}
			if ( 'text' === key ) {
				node.textContent = value;
			} else {
				node.setAttribute( key, true === value ? '' : String( value ) );
			}
		} );
		( kids || [] ).forEach( ( kid ) => kid && node.appendChild( kid ) );
		return node;
	};

	/**
	 * An SVG icon.
	 *
	 * @param {string} name Icon name.
	 * @param {number} size Size in px.
	 * @return {SVGElement} Icon.
	 */
	const icon = ( name, size ) => {
		const svg = document.createElementNS( SVG_NS, 'svg' );
		svg.setAttribute( 'width', size );
		svg.setAttribute( 'height', size );
		svg.setAttribute( 'viewBox', '0 0 24 24' );
		svg.setAttribute( 'aria-hidden', 'true' );
		svg.setAttribute( 'focusable', 'false' );
		svg.setAttribute( 'class', 'wcgs-au-svg' );
		( ICONS[ name ] || ICONS.speaker ).forEach( ( [ d, filled, noStroke ] ) => {
			const path = document.createElementNS( SVG_NS, 'path' );
			path.setAttribute( 'd', d );
			path.setAttribute( 'fill', filled ? 'currentColor' : 'none' );
			if ( ! noStroke ) {
				path.setAttribute( 'stroke', 'currentColor' );
				path.setAttribute( 'stroke-width', '2' );
				path.setAttribute( 'stroke-linecap', 'round' );
				path.setAttribute( 'stroke-linejoin', 'round' );
			}
			svg.appendChild( path );
		} );
		return svg;
	};

	/* ---------- Other media on the page ---------- */

	// YouTube and Vimeo embeds (the gallery's, its lightbox's, or the theme's).
	const VIDEO_IFRAME = /^https?:\/\/(?:[\w-]+\.)?(?:youtube(?:-nocookie)?\.com|youtu\.be|vimeo\.com)\//i;
	const isVideoIframe = ( node ) => !! node && 'IFRAME' === node.tagName && VIDEO_IFRAME.test( node.src || '' );

	/**
	 * Pause the page's videos and other sound: unmuted media elements, and
	 * YouTube and Vimeo embeds through their postMessage APIs (an embed
	 * without its API ignores the message).
	 *
	 * @param {HTMLMediaElement|null} own This player's own audio.
	 */
	const pauseOtherMedia = ( own ) => {
		document.querySelectorAll( 'video, audio' ).forEach( ( media ) => {
			if ( media !== own && ! media.paused && ! media.muted ) {
				media.pause();
			}
		} );
		document.querySelectorAll( 'iframe' ).forEach( ( frame ) => {
			if ( ! isVideoIframe( frame ) || ! frame.contentWindow ) {
				return;
			}
			const message = /vimeo\.com/i.test( frame.src ) ? { method: 'pause' } : { event: 'command', func: 'pauseVideo', args: '' };
			try {
				frame.contentWindow.postMessage( JSON.stringify( message ), '*' );
			} catch ( e ) {}
		} );
	};

	/* ---------- Settings → player config ---------- */

	/**
	 * Player config from the Product Audio settings.
	 *
	 * @param {Object} s Settings.
	 * @return {Object} Config.
	 */
	const toConfig = ( s ) => {
		s = s || {};
		const button = s.audio_button_color || {};
		const progress = s.audio_progress_color || {};
		return {
			icon: pick( s.audio_icon, [ 'speaker', 'headphones', 'music', 'mic' ], 'speaker' ),
			iconColor: str( button.icon, '#1D1D1F' ),
			controlBg: str( button.bg, '#FFFFFF' ),
			progress: str( progress.progress, '#7C3AED' ),
			track: str( progress.track, '#EFEFF1' ),
			showTime: isOn( s.audio_show_time, true ),
		};
	};

	/* ---------- Player ---------- */

	/**
	 * A player mounted in an element.
	 *
	 * @param {HTMLElement} root Mount element.
	 * @param {Object}      opts Options (see the file header).
	 */
	function Player( root, opts ) {
		this.root = root;
		this.state = { playing: false, t: 0 };
		this.length = 0;
		this.audio = null;
		this.timer = null;
		this.listeners = [];
		this.setOptions( opts );
		this.bindRoot();
		this.render();
		this.loadClip();
	}

	Player.prototype.setOptions = function ( opts ) {
		this.opts = Object.assign( { clips: [], settings: {}, i18n: {}, productImage: '', demo: false }, this.opts || {}, opts || {} );
		const clips = ( Array.isArray( this.opts.clips ) ? this.opts.clips : [] ).filter( ( item ) => item && ( item.src || this.opts.demo ) );
		this.clip = clips[ 0 ] || null;
		this.c = toConfig( this.opts.settings );
		if ( ! this.length && this.clip && this.clip.duration ) {
			this.length = num( this.clip.duration, 0 );
		}
	};

	Player.prototype.t = function ( key, fallback, ...args ) {
		return sprintf( this.opts.i18n[ key ] || fallback, ...args );
	};

	Player.prototype.on = function ( target, type, handler, options ) {
		target.addEventListener( type, handler, options );
		this.listeners.push( [ target, type, handler, options ] );
	};

	Player.prototype.bindRoot = function () {
		const root = this.root;
		// Clicks drive the player only: no lightbox, no slide change.
		this.on( root, 'click', ( e ) => {
			e.stopPropagation();
			const target = e.target.closest( '[data-act]' );
			if ( ! target || ! root.contains( target ) ) {
				return;
			}
			e.preventDefault();
			if ( 'toggle' === target.getAttribute( 'data-act' ) ) {
				this.toggle();
			} else {
				const rect = target.getBoundingClientRect();
				const rtl = 'rtl' === window.getComputedStyle( target ).direction;
				let x = rect.width ? ( e.clientX - rect.left ) / rect.width : 0;
				x = clamp( rtl ? 1 - x : x, 0, 1 );
				this.seekTo( x * this.length );
			}
		} );
		this.on( root, 'keydown', ( e ) => {
			if ( e.target.closest( '[data-act="seek"]' ) ) {
				this.seekKey( e );
			}
		} );
		// A video with sound starts: the player pauses. A muted one doesn't stop it.
		this.on(
			document,
			'play',
			( e ) => {
				if ( e.target !== this.audio && this.state.playing && e.target instanceof window.HTMLMediaElement && ! e.target.muted ) {
					this.pause();
				}
			},
			true
		);
		// Videos the gallery starts in an iframe (YouTube API players, the
		// lightbox) announce it with `wcgs:video-play`.
		this.on( document, 'wcgs:video-play', ( e ) => {
			if ( this.state.playing && ! ( e.detail && e.detail.muted ) ) {
				this.pause();
			}
		} );
		// A click into a YouTube or Vimeo embed (to play it) moves focus into its iframe.
		this.on( window, 'blur', () => {
			window.setTimeout( () => {
				if ( this.state.playing && isVideoIframe( document.activeElement ) ) {
					this.pause();
				}
			} );
		} );
	};

	Player.prototype.seekKey = function ( e ) {
		const steps = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5, PageUp: 30, PageDown: -30 };
		if ( 'Home' === e.key ) {
			this.seekTo( 0 );
		} else if ( 'End' === e.key ) {
			this.seekTo( this.length );
		} else if ( undefined !== steps[ e.key ] ) {
			this.seekTo( this.state.t + steps[ e.key ] );
		} else {
			return;
		}
		e.preventDefault();
	};

	/* ---------- Playback ---------- */

	Player.prototype.ensureAudio = function () {
		if ( this.audio || this.opts.demo ) {
			return;
		}
		const audio = new window.Audio();
		audio.preload = 'metadata';
		this.audio = audio;
		this.on( audio, 'timeupdate', () => {
			this.state.t = audio.currentTime || 0;
			this.tick();
		} );
		this.on( audio, 'loadedmetadata', () => {
			const length = audio.duration;
			// The server's length (WordPress rounds it) stands unless the
			// file's differs by a second or more: the clip keeps one length
			// before and after it plays.
			if (
				! isFinite( length ) ||
				length <= 0 ||
				( this.length && Math.abs( this.length - length ) < 1 )
			) {
				return;
			}
			this.length = length;
			this.tick();
		} );
		this.on( audio, 'play', () => this.setPlaying( true ) );
		this.on( audio, 'pause', () => this.setPlaying( false ) );
		this.on( audio, 'ended', () => this.ended() );
		// A file that can't be loaded (deleted, blocked, not audio): the
		// <audio> stays unpaused with nothing to play, and no `pause` comes.
		this.on( audio, 'error', () => {
			audio.pause();
			this.setPlaying( false );
		} );
	};

	Player.prototype.loadClip = function () {
		this.state.t = 0;
		if ( ! this.clip ) {
			return;
		}
		if ( this.opts.demo ) {
			this.length = this.length || num( this.clip.duration, 42 ) || 42;
			// A sample clip can start part-way, so the progress colors show (the design's preview).
			this.state.t = Math.min( Math.max( num( this.clip.start, 0 ), 0 ), this.length );
			this.tick();
			return;
		}
		this.ensureAudio();
		if ( this.audio.getAttribute( 'src' ) !== this.clip.src ) {
			// A clip whose length is known (an uploaded file) loads nothing
			// until it plays; another loads its metadata, for its length.
			// Setting `src` starts loading the new file: no load(), which
			// Chrome takes as a request for the whole file, whatever `preload`.
			this.audio.preload = this.length ? 'none' : 'metadata';
			this.audio.setAttribute( 'src', this.clip.src );
		}
	};

	Player.prototype.play = function () {
		if ( ! this.clip ) {
			return;
		}
		if ( this.opts.demo ) {
			this.setPlaying( true );
			window.clearInterval( this.timer );
			this.timer = window.setInterval( () => {
				this.state.t += 0.25;
				if ( this.state.t >= this.length ) {
					this.ended();
				} else {
					this.tick();
				}
			}, 250 );
			return;
		}
		this.ensureAudio();
		const audio = this.audio;
		if ( audio.error ) {
			// The file couldn't be loaded before: asked for again.
			audio.load();
		}
		const promise = audio.play();
		// Autoplay with sound is often blocked until the shopper interacts.
		// A play cut short by a new source (AbortError) leaves the next
		// play going: only a player left paused shows paused.
		if ( promise && promise.catch ) {
			promise.catch( () => {
				if ( audio.paused ) {
					this.setPlaying( false );
				}
			} );
		}
	};

	Player.prototype.pause = function () {
		if ( this.opts.demo ) {
			window.clearInterval( this.timer );
			this.setPlaying( false );
			return;
		}
		if ( this.audio ) {
			this.audio.pause();
		}
	};

	Player.prototype.toggle = function () {
		if ( this.state.playing ) {
			this.pause();
		} else {
			this.play();
		}
	};

	// The clip ended: back to the start, paused.
	Player.prototype.ended = function () {
		this.pause();
		this.state.t = 0;
		if ( this.audio ) {
			this.audio.currentTime = 0;
		}
		this.setPlaying( false, true );
	};

	Player.prototype.seekTo = function ( time ) {
		// Unknown length (a stream, or metadata still loading): nothing to seek to, and the time stays as it is.
		if ( ! this.length ) {
			return;
		}
		const t = clamp( time, 0, this.length );
		this.state.t = t;
		if ( this.audio ) {
			this.audio.currentTime = t;
		}
		this.tick();
	};

	Player.prototype.setPlaying = function ( playing, force ) {
		if ( this.state.playing === playing && ! force ) {
			return;
		}
		if ( playing && ! this.state.playing ) {
			pauseOtherMedia( this.audio );
		}
		this.state.playing = playing;
		this.render();
	};

	/* ---------- Rendering ---------- */

	// "0:14 / 0:42"; just the elapsed time while the length is unknown.
	Player.prototype.timeOf = function ( t, d ) {
		return d ? fmt( t ) + ' / ' + fmt( d ) : fmt( t );
	};

	Player.prototype.playButton = function () {
		const title = this.clip ? this.clip.title : '';
		const label = this.state.playing ? this.t( 'pause', 'Pause %s', title ) : this.t( 'play', 'Play %s', title );
		// The label says Play or Pause, so no aria-pressed: "Pause X, pressed" would contradict it.
		return el(
			'button',
			'wcgs-au-btn',
			{ type: 'button', 'data-act': 'toggle', 'data-f': 'toggle', 'aria-label': label },
			[ icon( this.state.playing ? 'pause' : this.c.icon, ICON_SIZE ) ]
		);
	};

	Player.prototype.seekBar = function () {
		return el(
			'div',
			'wcgs-au-seek',
			{
				'data-act': 'seek',
				'data-f': 'seek',
				'data-r': 'seek',
				role: 'slider',
				tabindex: '0',
				'aria-label': this.t( 'seek', 'Seek' ),
				'aria-valuemin': '0',
				'aria-valuemax': String( Math.round( this.length ) ),
				'aria-valuenow': String( Math.round( Math.min( this.state.t, this.length ) ) ),
				'aria-valuetext': this.timeOf( this.state.t, this.length ),
			},
			[ el( 'span', 'wcgs-au-track', {}, [ el( 'span', 'wcgs-au-fill' ) ] ) ]
		);
	};

	Player.prototype.timeValue = function ( role ) {
		if ( 'total' === role ) {
			return this.length ? fmt( this.length ) : '';
		}
		return fmt( this.state.t );
	};

	Player.prototype.render = function () {
		const root = this.root;
		const c = this.c;
		// Keep keyboard focus on the same control across the redraw.
		const active = root.ownerDocument.activeElement;
		const focused = active && root.contains( active ) ? active.getAttribute( 'data-f' ) : null;

		root.style.setProperty( '--wcgs-au-btn-bg', c.controlBg );
		root.style.setProperty( '--wcgs-au-btn-fg', c.iconColor );
		root.style.setProperty( '--wcgs-au-prog', c.progress );
		root.style.setProperty( '--wcgs-au-track', c.track );
		root.className = [
			'wcgs-audio',
			'wcgs-audio--block',
			'wcgs-au-style-card',
			'wcgs-au-width-full',
			'is-boxed',
			this.state.playing ? 'is-playing' : '',
			this.state.playing || this.state.t > 0 ? 'has-progress' : '',
			'spswiper-no-swiping',
		]
			.filter( Boolean )
			.join( ' ' );
		root.setAttribute( 'role', 'region' );
		root.setAttribute( 'aria-label', this.t( 'player', 'Audio player' ) );

		const frag = document.createDocumentFragment();
		if ( this.clip ) {
			const cover = this.opts.productImage;
			frag.appendChild(
				el( 'div', 'wcgs-au-card', {}, [
					el( 'div', 'wcgs-au-row', {}, [
						cover ? el( 'span', 'wcgs-au-cover', {}, [ el( 'img', '', { src: cover, alt: '', loading: 'lazy', decoding: 'async' } ) ] ) : null,
						el( 'span', 'wcgs-au-text', {}, [ el( 'span', 'wcgs-au-title', { text: this.clip.title || '' } ) ] ),
						this.playButton(),
					] ),
					el( 'div', 'wcgs-au-progress-row', {}, [
						c.showTime ? el( 'span', 'wcgs-au-time', { 'data-r': 'elapsed', text: this.timeValue( 'elapsed' ) } ) : null,
						this.seekBar(),
						c.showTime ? el( 'span', 'wcgs-au-time', { 'data-r': 'total', text: this.timeValue( 'total' ) } ) : null,
					] ),
				] )
			);
		}
		root.replaceChildren( frag );
		this.tick();

		if ( focused ) {
			const target = root.querySelector( '[data-f="' + focused + '"]' );
			if ( target ) {
				target.focus( { preventScroll: true } );
			}
		}
	};

	// Progress and time: updated in place while playing.
	Player.prototype.tick = function () {
		const root = this.root;
		const d = this.length;
		const t = this.state.t;
		const pct = d ? clamp( ( t / d ) * 100, 0, 100 ) : 0;
		root.style.setProperty( '--wcgs-au-p', pct.toFixed( 2 ) );
		root.classList.toggle( 'has-progress', this.state.playing || t > 0 );
		root.querySelectorAll( '[data-r]' ).forEach( ( node ) => {
			const role = node.getAttribute( 'data-r' );
			if ( 'seek' === role ) {
				node.setAttribute( 'aria-valuemax', String( Math.round( d ) ) );
				// Within aria-valuemax: 0 while the length is unknown (aria-valuetext still gives the time).
				node.setAttribute( 'aria-valuenow', String( Math.round( Math.min( t, d ) ) ) );
				node.setAttribute( 'aria-valuetext', this.timeOf( t, d ) );
			} else {
				const value = this.timeValue( role );
				if ( node.textContent !== value ) {
					node.textContent = value;
				}
			}
		} );
	};

	Player.prototype.update = function ( opts ) {
		this.setOptions( opts );
		if ( this.audio && this.clip && this.audio.getAttribute( 'src' ) !== this.clip.src ) {
			this.pause();
			// The new clip's length, from the server (0: read from the file).
			this.length = num( this.clip.duration, 0 );
			this.loadClip();
		}
		this.render();
	};

	Player.prototype.destroy = function () {
		window.clearInterval( this.timer );
		if ( this.audio ) {
			this.audio.pause();
			this.audio.removeAttribute( 'src' );
			this.audio.load();
		}
		this.listeners.forEach( ( [ target, type, handler, options ] ) => target.removeEventListener( type, handler, options ) );
		this.listeners = [];
		this.root.replaceChildren();
		this.root.removeAttribute( 'style' );
	};

	/* ---------- Placement on the product page ---------- */

	/**
	 * Where a summary placement goes when the theme printed no slot for it
	 * (e.g. Add to Cart on an out-of-stock product).
	 *
	 * @param {string} placement Placement.
	 * @param {Object} anchors   `{ placement: [ selector, 'before'|'after' ] }`.
	 * @return {HTMLElement|null} Mount element.
	 */
	const fallbackSlot = ( placement, anchors ) => {
		const rule = anchors && anchors[ placement ];
		if ( ! rule ) {
			return null;
		}
		const scope = document.querySelector( '.single-product div.product, .wp-block-woocommerce-single-product, main' ) || document;
		const target = scope.querySelector( rule[ 0 ] );
		if ( ! target ) {
			return null;
		}
		const slot = document.createElement( 'div' );
		slot.className = 'wcgs-audio-slot';
		target.insertAdjacentElement( 'before' === rule[ 1 ] ? 'beforebegin' : 'afterend', slot );
		return slot;
	};

	/**
	 * Mount the product's player where the settings place it.
	 *
	 * @param {Object} data `wcgs_audio`: `{ clips, settings, productImage, i18n, anchors, demo }`.
	 * @return {Object|null} `{ player, destroy }`.
	 */
	const mountProduct = ( data ) => {
		if ( ! data || ! Array.isArray( data.clips ) || ! data.clips.length ) {
			return null;
		}
		const settings = data.settings || {};
		const placement = settings.audio_placement || 'below_gallery';
		const opts = { settings, clips: data.clips, productImage: data.productImage, i18n: data.i18n || {}, demo: !! data.demo };
		const gallery = document.getElementById( 'wpgs-gallery' );

		let slot = null;
		if ( 'below_gallery' === placement && gallery ) {
			// Inside the gallery, last: `#wpgs-gallery + .summary` stays
			// adjacent. A side-thumbnails gallery is a flex row, which then
			// wraps to put the player on a line of its own (a column must
			// not wrap: the thumbnail slider would measure no width limit).
			slot = document.createElement( 'div' );
			slot.className = 'wcgs-audio-slot wcgs-audio-slot--below-gallery';
			gallery.appendChild( slot );
			const style = window.getComputedStyle( gallery );
			gallery.classList.toggle( 'wcgs-audio-wrap', -1 !== style.display.indexOf( 'flex' ) && 0 === style.flexDirection.indexOf( 'row' ) );
		} else {
			// Below the gallery, with no gallery on the page: below the title.
			slot = document.querySelector( '.wcgs-audio-slot[data-slot="' + placement + '"]' ) || fallbackSlot( 'below_gallery' === placement ? 'below_title' : placement, data.anchors );
		}
		if ( ! slot ) {
			return null;
		}
		const mount = document.createElement( 'div' );
		slot.appendChild( mount );
		const player = new Player( mount, opts );
		return {
			player,
			destroy: () => {
				player.destroy();
				mount.remove();
				if ( slot.classList.contains( 'wcgs-audio-slot--below-gallery' ) ) {
					gallery.classList.remove( 'wcgs-audio-wrap' );
					slot.remove();
				}
			},
		};
	};

	window.WcgsAudioPlayer = {
		mount: ( element, opts ) => new Player( element, opts ),
		mountProduct,
	};

	const start = () => {
		if ( window.wcgs_audio ) {
			window.WcgsAudioPlayer.instance = mountProduct( window.wcgs_audio );
		}
	};
	if ( 'loading' === document.readyState ) {
		document.addEventListener( 'DOMContentLoaded', start );
	} else {
		start();
	}
} )( window, document );

/**
 * ---------------------------------------------------------------------
 * 2. Product Audio box
 * ---------------------------------------------------------------------
 *
 * Product Audio box on the product edit screen: one card for the product's
 * clip (title, and an uploaded file). The hidden field keeps every stored
 * clip as JSON, which `woocommerce_process_product_meta` saves: the box
 * edits the first clip's title and file and leaves the rest of it (a URL,
 * a caption, a cover) and any other clip (added with Reno Product Gallery
 * Pro) as they are.
 *
 * The Upload / URL switch shows URL as a locked Pro option: a clip from a
 * link (an audio file's URL, or a streaming link) is a Pro feature.
 *
 * @since 4.1.0
 */
( function () {
	'use strict';

	const settings = window.wcgsProductAudio || {};
	const i18n = settings.i18n || {};

	const ICON_TRASH =
		'<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V4h6v3"></path></svg>';
	// The dashboard's Pro crown.
	const ICON_CROWN =
		'<svg class="wcgs-audio-clip__crown" width="13" height="13" viewBox="0 0.75 24 24" fill="none" stroke="#C98A0B" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M3.5 8.5 7 11l5-6.5 5 6.5 3.5-2.5-1.75 9.5H5.25zM5.5 21h13"></path></svg>';

	/**
	 * An element from one tag of HTML.
	 *
	 * @param {string} html HTML.
	 * @return {Element} Element.
	 */
	const el = ( html ) => {
		const template = document.createElement( 'template' );
		template.innerHTML = html;
		return template.content.firstElementChild;
	};

	/**
	 * Set attributes (an undefined value leaves the attribute alone, null
	 * removes it).
	 *
	 * @param {Element} element    Element.
	 * @param {Object}  attributes Name/value pairs.
	 * @return {Element} Element.
	 */
	const attr = ( element, attributes ) => {
		Object.keys( attributes ).forEach( ( name ) => {
			const value = attributes[ name ];
			if ( null === value ) {
				element.removeAttribute( name );
			} else if ( undefined !== value ) {
				element.setAttribute( name, value );
			}
		} );
		return element;
	};

	/**
	 * Set an element's text (undefined leaves it alone).
	 *
	 * @param {Element} element Element.
	 * @param {string}  value   Text.
	 * @return {Element} Element.
	 */
	const text = ( element, value ) => {
		if ( undefined !== value ) {
			element.textContent = value;
		}
		return element;
	};

	/**
	 * The text of a Media Library title, which WordPress keeps as HTML
	 * ("&" as "&amp;"). A textarea parses no tags: nothing loads or runs.
	 *
	 * @param {string} html Title.
	 * @return {string} Text.
	 */
	const plain = ( html ) => {
		const node = document.createElement( 'textarea' );
		node.innerHTML = html || '';
		return node.value;
	};

	/**
	 * A clip with every stored field, plus what the box shows of its file.
	 *
	 * @param {Object} clip Stored clip.
	 * @return {Object} Clip.
	 */
	const normalize = ( clip ) => ( {
		title: clip.title || '',
		caption: clip.caption || '',
		source: 'url' === clip.source ? 'url' : 'upload',
		attachment_id: parseInt( clip.attachment_id, 10 ) || 0,
		url: clip.url || '',
		cover_id: parseInt( clip.cover_id, 10 ) || 0,
		file: clip.file || '',
		info: clip.info || '',
		// Read only (never saved): its file was deleted from the Media Library.
		file_deleted: !! clip.file_deleted,
	} );

	/**
	 * What the box says under a clip without a file, which doesn't play
	 * (Woo_Gallery_Slider_Product_Audio::get_clips()): one with a URL (added
	 * in Pro) is kept for Pro; one without is dropped by the save
	 * (Woo_Gallery_Slider_Product_Audio::sanitize_clips()).
	 *
	 * @param {Object} clip Clip.
	 * @return {string} Warning, or '' when the clip plays.
	 */
	const warningOf = ( clip ) => {
		if ( clip.attachment_id > 0 ) {
			return '';
		}
		if ( clip.url ) {
			return i18n.urlPro || '';
		}
		return ( clip.file_deleted ? i18n.fileDeleted : i18n.noAudio ) || '';
	};

	// One media frame, opened again for each pick (a new frame each time
	// would leave the previous ones' views in memory).
	let frame = null;
	let onPick = null;

	/**
	 * Open a single-pick audio frame of the Media Library.
	 *
	 * @param {Function} onSelect Called with the picked attachment's JSON.
	 */
	const pickAudio = ( onSelect ) => {
		if ( ! window.wp || ! window.wp.media ) {
			return;
		}
		if ( ! frame ) {
			frame = window.wp.media( {
				title: i18n.pickAudio,
				library: { type: 'audio' },
				button: { text: i18n.useThis },
				multiple: false,
			} );
			frame.on( 'select', () => {
				const attachment = frame.state().get( 'selection' ).first();
				if ( attachment && onPick ) {
					onPick( attachment.toJSON() );
				}
			} );
			// Each pick starts with nothing selected, as a new frame did.
			frame.on( 'open', () => frame.state().get( 'selection' ).reset() );
		}
		onPick = onSelect;
		frame.open();
	};

	/**
	 * One Product Audio box.
	 *
	 * @param {Element} box `.wcgs-audio-box`.
	 */
	const AudioBox = function ( box ) {
		const input = box.querySelector( '.wcgs-audio-box__input' );
		const list = box.querySelector( '.wcgs-audio-box__list' );
		const add = box.querySelector( '.wcgs-audio-box__add' );
		let clips = [];

		try {
			const parsed = JSON.parse( input.value || '[]' );
			clips = Array.isArray( parsed ) ? parsed.map( normalize ) : [];
		} catch ( e ) {
			clips = [];
		}

		// Every clip, every stored field: only the first clip's title and file change here.
		const save = () => {
			input.value = JSON.stringify(
				clips.map( ( clip ) => ( {
					title: clip.title,
					caption: clip.caption,
					source: clip.source,
					attachment_id: clip.attachment_id,
					url: clip.url,
					cover_id: clip.cover_id,
				} ) )
			);
			add.hidden = clips.length > 0;
		};

		// Upload / URL: Upload is the one source here, so it is always the
		// selected one; URL is a locked Pro option.
		const sourceSwitch = () => {
			const source = el(
				'<div class="wcgs-audio-clip__source" role="group"></div>'
			);
			attr( source, { 'aria-label': i18n.source } );

			const upload = el(
				'<button type="button" class="wcgs-audio-clip__seg is-active" aria-pressed="true"></button>'
			);
			text( upload, i18n.upload );

			// Not a source to pick: pressing it does nothing.
			const url = el(
				'<button type="button" class="wcgs-audio-clip__seg is-locked" aria-pressed="false" aria-disabled="true"></button>'
			);
			url.append( document.createTextNode( i18n.url || '' ) );
			url.insertAdjacentHTML( 'beforeend', ICON_CROWN );
			attr( url, { title: i18n.locked } );

			source.append( upload, url );
			return source;
		};

		const card = ( clip ) => {
			const cardEl = el( '<div class="wcgs-audio-clip"></div>' );

			// Remove (shown on hover or focus).
			const remove = el(
				'<button type="button" class="wcgs-audio-clip__remove"></button>'
			);
			remove.innerHTML = ICON_TRASH;
			attr( remove, { title: i18n.remove, 'aria-label': i18n.remove } );
			remove.addEventListener( 'click', () => {
				clips.splice( 0, 1 );
				save();
				render();
				( clips.length
					? list.querySelector( '.wcgs-audio-clip__title' )
					: add
				).focus();
			} );
			cardEl.appendChild( remove );

			const title = el(
				'<input type="text" class="wcgs-audio-clip__title" />'
			);
			title.value = clip.title;
			attr( title, {
				placeholder: i18n.title,
				'aria-label': i18n.title,
			} );
			title.addEventListener( 'input', function () {
				clip.title = this.value;
				save();
			} );
			cardEl.appendChild( title );

			cardEl.appendChild( sourceSwitch() );

			const file = el( '<div class="wcgs-audio-clip__file"></div>' );
			const choose = el(
				'<button type="button" class="wcgs-audio-clip__choose"></button>'
			);
			text( choose, i18n.chooseFile );
			choose.addEventListener( 'click', () =>
				pickAudio( ( audio ) => {
					// The file plays from now on, here and in Pro; a URL the
					// clip had (from Pro) is kept.
					clip.source = 'upload';
					clip.attachment_id = audio.id;
					clip.file_deleted = false;
					clip.file = audio.filename || plain( audio.title );
					clip.info = [
						audio.fileLength,
						audio.filesizeHumanReadable,
					]
						.filter( Boolean )
						.join( ' · ' );
					if ( ! clip.title ) {
						clip.title = plain( audio.title );
					}
					save();
					render( '.wcgs-audio-clip__choose' );
				} )
			);
			file.appendChild( choose );
			const name = el( '<div class="wcgs-audio-clip__name"></div>' );
			const filename = el(
				'<span class="wcgs-audio-clip__filename"></span>'
			);
			text( filename, clip.attachment_id ? clip.file : i18n.noFile );
			filename.classList.toggle( 'is-empty', ! clip.attachment_id );
			name.appendChild( filename );
			if ( clip.attachment_id && clip.info ) {
				name.appendChild(
					text(
						el( '<span class="wcgs-audio-clip__info"></span>' ),
						clip.info
					)
				);
			}
			file.appendChild( name );
			cardEl.appendChild( file );

			// No file: say what becomes of the clip.
			const warning = warningOf( clip );
			const warn = text(
				el( '<p class="wcgs-audio-clip__warn"></p>' ),
				warning
			);
			warn.hidden = ! warning;
			cardEl.appendChild( warn );

			return cardEl;
		};

		// The first clip only. `focus` (a selector in the card) puts keyboard
		// focus back on the control that caused the redraw, which it replaced.
		const render = ( focus ) => {
			list.textContent = '';
			if ( clips.length ) {
				list.appendChild( card( clips[ 0 ] ) );
			}
			const target = focus ? list.querySelector( focus ) : null;
			if ( target ) {
				target.focus();
			}
		};

		add.addEventListener( 'click', () => {
			if ( clips.length ) {
				return;
			}
			clips.push( normalize( {} ) );
			save();
			render();
			const title = list.querySelector( '.wcgs-audio-clip__title' );
			if ( title ) {
				title.focus();
			}
		} );

		save();
		render();
	};

	// Runs only where the box is printed (the store and the preview frame have none).
	const ready = () => {
		document.querySelectorAll( '.wcgs-audio-box' ).forEach( ( box ) => {
			AudioBox( box );
		} );
	};
	if ( 'loading' === document.readyState ) {
		document.addEventListener( 'DOMContentLoaded', ready );
	} else {
		setTimeout( ready );
	}
} )();

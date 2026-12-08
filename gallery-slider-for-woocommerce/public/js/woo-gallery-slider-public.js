(function () {
	'use strict';
	// Translated strings from wcgs_object.wcgs_i18n (PHP __()), with the English text as fallback.
	const wcgsI18n = (key, fallback) => {
		const i18n = (typeof wcgs_object !== 'undefined' && wcgs_object.wcgs_i18n) || {};
		return i18n[key] || fallback;
	};
	// Fancybox `l10n` option: its toolbar, arrow and error labels in the site language.
	const lightboxL10n = () => {
		const l10n = wcgsI18n('fancybox', null);
		return l10n && 'object' === typeof l10n ? { l10n } : {};
	};
	// Accessible video iframe title, e.g. "Vimeo video" (wcgs_i18n.video_title is "%s video" translated).
	const videoTitle = (host) => wcgsI18n('video_title', '%s video').replace('%s', host);
	const escAttr = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#039;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
	// A video starts in an iframe (YouTube API player, lightbox): the Product
	// Audio player pauses for it, unless it is muted (public/js/product-audio.js;
	// <video> elements it hears itself).
	const announceVideoPlay = (muted) => document.dispatchEvent(new CustomEvent('wcgs:video-play', { detail: { muted: !!muted } }));
	// Tablet and mobile values of the responsive settings (Woo_Gallery_Slider_Responsive).
	// wcgs_object.wcgs_settings arrives in the runtime shape: each setting's own key holds the
	// desktop value, and device_overrides holds what differs on tablets and phones (the max
	// widths come from wcgs_object.wcgs_breakpoints: 1024px and 767px). Mobile inherits tablet,
	// and a nested value (e.g. thumbnails_sliders_space) differs per sub key. The dynamic CSS has
	// the matching media queries; this covers what the gallery script reads. Without device
	// values it changes nothing.
	const isDeviceMap = (value) => !!value && 'object' === typeof value && !Array.isArray(value);
	const copySettings = (value) => JSON.parse(JSON.stringify(value));
	// Max width per device, largest first: Woo_Gallery_Slider_Responsive::devices().
	const deviceBreakpoints = () => {
		const localized = typeof wcgs_object !== 'undefined' && isDeviceMap(wcgs_object.wcgs_breakpoints) ? wcgs_object.wcgs_breakpoints : {};
		const widths = Object.assign({ tablet: 1024, mobile: 767 }, localized);
		return [['tablet', parseInt(widths.tablet, 10) || 1024], ['mobile', parseInt(widths.mobile, 10) || 767]];
	};
	const wcgsDevices = {
		breakpoints: deviceBreakpoints(),
		// Settings the gallery script reads (the rest are CSS only).
		scriptKeys: ['thumbnails_item_to_show', 'vertical_thumbs_width', 'thumbnails_sliders_space'],
		// The desktop values, kept by start() before the device's values go in.
		desktop: null,
		// scriptValues() per device; the desktop values never change after start().
		scriptCache: {},
		// One MediaQueryList per device, made on first use: [[device, list]].
		lists: null,
		// The callback of watch(), and whether the lists call it yet.
		onDeviceChange: null,
		watching: false,
		queries() {
			if (!this.lists) {
				this.lists = window.matchMedia ? this.breakpoints.map(([name, maxWidth]) => [name, window.matchMedia(`screen and (max-width: ${maxWidth}px)`)]) : [];
			}
			return this.lists;
		},
		// The device of the viewport, by the same queries as the CSS.
		current() {
			let device = 'desktop';
			this.queries().forEach(([name, list]) => {
				if (list.matches) {
					device = name;
				}
			});
			return device;
		},
		// Call onChange() when the viewport moves into another device's media query. The lists
		// only fire on a crossing, so nothing runs while a resize stays within one device. A later
		// call replaces the callback. Without device values there is nothing to watch.
		watch(onChange) {
			if (!this.desktop) {
				return;
			}
			this.onDeviceChange = onChange;
			if (this.watching) {
				return;
			}
			this.watching = true;
			const listener = () => this.onDeviceChange && this.onDeviceChange(this.current());
			this.queries().forEach(([, list]) => {
				if (list.addEventListener) {
					list.addEventListener('change', listener);
				} else if (list.addListener) {
					// Safari before 14.
					list.addListener(listener);
				}
			});
		},
		// The device values per device, largest first; non-objects (an empty PHP array) count as none.
		overrides(settings) {
			const all = settings && isDeviceMap(settings.device_overrides) ? settings.device_overrides : {};
			return this.breakpoints.map(([name]) => [name, isDeviceMap(all[name]) ? all[name] : {}]);
		},
		// Put a device's values into the settings, in place.
		apply(settings, device) {
			if ('desktop' === device) {
				return settings;
			}
			for (const [name, values] of this.overrides(settings)) {
				Object.keys(values).forEach((key) => {
					const value = values[key];
					if (Array.isArray(value) || (isDeviceMap(value) && !Object.keys(value).length)) {
						return;
					}
					if (isDeviceMap(value)) {
						settings[key] = Object.assign({}, isDeviceMap(settings[key]) ? settings[key] : {}, value);
					} else if (null !== value && undefined !== value && '' !== value) {
						settings[key] = value;
					}
				});
				if (name === device) {
					break;
				}
			}
			return settings;
		},
		// Keep the desktop values once, then put the viewport's device values into the settings
		// (in place, as the gallery script also rewrites them). Returns the device.
		start(settings) {
			if (!this.desktop && !this.overrides(settings).some(([, values]) => Object.keys(values).length)) {
				return 'desktop';
			}
			this.desktop = this.desktop || copySettings(settings);
			const device = this.current();
			this.apply(settings, device);
			return device;
		},
		// The settings the script reads, as one device sees them.
		scriptValues(device) {
			if (!(device in this.scriptCache)) {
				const values = this.apply(copySettings(this.desktop || {}), device);
				this.scriptCache[device] = JSON.stringify(this.scriptKeys.map((key) => values[key]));
			}
			return this.scriptCache[device];
		},
		// Whether the viewport now shows another device whose script-read values differ from the
		// ones the gallery started with, so it needs a fresh start.
		needsRestart(startDevice) {
			if (!this.desktop) {
				return false;
			}
			const device = this.current();
			return device !== startDevice && this.scriptValues(device) !== this.scriptValues(startDevice);
		},
	};

	// Field defaults (Woo_Gallery_Slider_Global_Settings_API) of the settings the script reads as
	// numbers or nested values: a fresh install or old saved data may lack them, and an empty PHP
	// array arrives as []. Nested values are filled per sub key. Product/engine.js has the same list.
	const settingDefaults = {
		gallery_layout: 'horizontal',
		gallery_width: 50,
		gallery_responsive_width: { width: 0, height: 720, height2: 480, unit: 'px' },
		thumbnails_item_to_show: 4,
		vertical_thumbs_width: 20,
		thumbnails_sliders_space: { width: 6, height: 6 },
		slide_orientation: 'horizontal',
		fade_slide: 'slide',
		autoplay_interval: 3000,
		autoplay_speed: 300,
		lightbox_icon: 'search',
		lightbox_icon_position: 'top_right',
		grayscale: 'gray_off',
	};
	// The settings with the defaults put in, in place (the script mutates them anyway).
	const withSettingDefaults = (settings) => {
		const values = isDeviceMap(settings) ? settings : {};
		Object.keys(settingDefaults).forEach((key) => {
			const fallback = settingDefaults[key];
			if (isDeviceMap(fallback)) {
				values[key] = Object.assign({}, fallback, isDeviceMap(values[key]) ? values[key] : {});
			} else if (undefined === values[key] || null === values[key] || '' === values[key]) {
				values[key] = fallback;
			}
		});
		return values;
	};

	/*
	 * DOM helpers. This script ran on jQuery until 4.1.0; each helper gives the
	 * same result as the jQuery call it replaced (measurements, inline styles,
	 * class strings, animation timing), so the gallery behaves as before.
	 */
	// All matches of a selector in root (document by default); none without a root.
	const qsa = (selector, root = document) => (root ? Array.from(root.querySelectorAll(selector)) : []);
	// The first match of a selector in root, or null.
	const qs = (selector, root = document) => (root ? root.querySelector(selector) : null);
	// An element, a list of them or nothing, as an array.
	const toArray = (items) => {
		if (!items) {
			return [];
		}
		if (Array.isArray(items)) {
			return items;
		}
		return items.nodeType || items === window ? [items] : Array.from(items);
	};
	// .find() on several elements: their unique matches, in document order.
	const findAll = (elements, selector) => {
		const list = toArray(elements);
		const found = [];
		list.forEach((element) => {
			element.querySelectorAll(selector).forEach((node) => {
				if (!found.includes(node)) {
					found.push(node);
				}
			});
		});
		if (list.length > 1) {
			found.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
		}
		return found;
	};
	// .parents( selector ): every matching ancestor.
	const parentsOf = (elements, selector) => {
		const found = [];
		toArray(elements).forEach((element) => {
			for (let parent = element.parentElement; parent; parent = parent.parentElement) {
				if (parent.matches(selector) && !found.includes(parent)) {
					found.push(parent);
				}
			}
		});
		return found;
	};
	// .eq( index ): a negative index counts from the end.
	const eqOf = (elements, index) => {
		const i = +index + (index < 0 ? elements.length : 0);
		return i >= 0 && i < elements.length ? elements[i] : undefined;
	};
	// .attr( name ): undefined when the attribute is missing.
	const attrOf = (element, name) => {
		const value = element ? element.getAttribute(name) : null;
		return null === value ? undefined : value;
	};
	// $.isEmptyObject() and $.merge().
	const isEmptyObject = (obj) => {
		for (const name in obj) {
			return false;
		}
		return true;
	};
	const mergeInto = (first, second) => {
		const len = +second.length;
		let i = first.length;
		for (let j = 0; j < len; j++) {
			first[i++] = second[j];
		}
		first.length = i;
		return first;
	};
	// $.each(): arrays and array-likes by index, other objects by key;
	// returning false stops it.
	const eachOf = (obj, callback) => {
		const length = !!obj && 'length' in obj && obj.length;
		const isArrayLike = Array.isArray(obj) || 0 === length || ('number' === typeof length && length > 0 && (length - 1) in obj);
		if (isArrayLike && 'function' !== typeof obj && obj !== window) {
			for (let i = 0; i < obj.length; i++) {
				if (false === callback.call(obj[i], i, obj[i])) {
					break;
				}
			}
		} else {
			for (const i in obj) {
				if (false === callback.call(obj[i], i, obj[i])) {
					break;
				}
			}
		}
		return obj;
	};
	// .parent(): the parent element, or null.
	const parentOf = (element) => (element ? element.parentElement : null);
	// .text( value ) on each element.
	const setText = (elements, value) => toArray(elements).forEach((element) => {
		element.textContent = value;
	});

	// Classes, written like jQuery: the class attribute changes only when a class does.
	const classTokens = (value) => String(value ?? '').match(/[^\x20\t\r\n\f]+/g) || [];
	const changeClasses = (elements, value, add) => {
		const tokens = classTokens(value);
		if (!tokens.length) {
			return;
		}
		toArray(elements).forEach((element) => {
			if (1 !== element.nodeType) {
				return;
			}
			const current = element.getAttribute('class') || '';
			let classes = ' ' + classTokens(current).join(' ') + ' ';
			tokens.forEach((token) => {
				if (add) {
					if (classes.indexOf(' ' + token + ' ') < 0) {
						classes += token + ' ';
					}
				} else {
					while (classes.indexOf(' ' + token + ' ') > -1) {
						classes = classes.replace(' ' + token + ' ', ' ');
					}
				}
			});
			const final = classTokens(classes).join(' ');
			if (current !== final) {
				element.setAttribute('class', final);
			}
		});
	};
	const addClass = (elements, value) => changeClasses(elements, value, true);
	const removeClass = (elements, value) => changeClasses(elements, value, false);
	// Whether any of the elements has the class.
	const hasClass = (elements, value) => toArray(elements).some((element) => 1 === element.nodeType && (' ' + classTokens(element.getAttribute('class')).join(' ') + ' ').indexOf(' ' + value + ' ') > -1);

	// Inline styles, set like jQuery's .css( name, value ): numbers get `px`
	// (not the unitless properties), null and NaN change nothing, and a width
	// or height below 0 becomes 0.
	const unitlessCss = ['animationIterationCount', 'aspectRatio', 'borderImageSlice', 'columnCount', 'flexGrow', 'flexShrink', 'fontWeight', 'gridArea', 'gridColumn', 'gridColumnEnd', 'gridColumnStart', 'gridRow', 'gridRowEnd', 'gridRowStart', 'lineHeight', 'opacity', 'order', 'orphans', 'scale', 'widows', 'zIndex', 'zoom', 'fillOpacity', 'floodOpacity', 'stopOpacity', 'strokeMiterlimit', 'strokeOpacity'];
	const setStyle = (element, name, value) => {
		if (!element || !element.style || null == value || value !== value) {
			return;
		}
		const isCustomProp = 0 === name.indexOf('--');
		const prop = isCustomProp ? name : name.replace(/^-ms-/, 'ms-').replace(/-([a-z])/g, (all, letter) => letter.toUpperCase());
		if ('number' === typeof value && !isCustomProp) {
			value += unitlessCss.includes(prop) ? '' : 'px';
		}
		if ('width' === prop || 'height' === prop) {
			const parts = /^([+-]?(?:\d*\.|)\d+(?:[eE][+-]?\d+|))([a-z%]*)$/i.exec(value);
			if (parts) {
				value = Math.max(0, parts[1]) + (parts[2] || 'px');
			}
		}
		if (isCustomProp) {
			element.style.setProperty(name, value);
		} else {
			element.style[prop] = value;
		}
	};
	// .css( name, value ) or .css( { name: value } ) on each element.
	const css = (elements, name, value) => {
		toArray(elements).forEach((element) => {
			if ('object' === typeof name) {
				Object.keys(name).forEach((key) => setStyle(element, key, name[key]));
			} else {
				setStyle(element, name, value);
			}
		});
	};

	// .show() and .hide(): hide() keeps the inline display that show() puts back;
	// show() gives an element its tag's default display when a stylesheet hides it.
	const hiddenDisplays = new WeakMap();
	const defaultDisplays = {};
	const defaultDisplay = (element) => {
		const name = element.nodeName;
		if (!defaultDisplays[name]) {
			const temp = document.body.appendChild(document.createElement(name));
			let display = getComputedStyle(temp).display;
			temp.parentNode.removeChild(temp);
			defaultDisplays[name] = 'none' === display ? 'block' : display;
		}
		return defaultDisplays[name];
	};
	const isHiddenWithinTree = (element) => 'none' === element.style.display || ('' === element.style.display && element.isConnected && 'none' === getComputedStyle(element).display);
	const showHide = (elements, show) => {
		const list = toArray(elements);
		const values = [];
		list.forEach((element, index) => {
			if (!element.style) {
				return;
			}
			const display = element.style.display;
			if (show) {
				if ('none' === display) {
					values[index] = hiddenDisplays.get(element) || null;
					if (!values[index]) {
						element.style.display = '';
					}
				}
				if ('' === element.style.display && isHiddenWithinTree(element)) {
					values[index] = defaultDisplay(element);
				}
			} else if ('none' !== display) {
				values[index] = 'none';
				hiddenDisplays.set(element, display);
			}
		});
		list.forEach((element, index) => {
			if (null != values[index]) {
				element.style.display = values[index];
			}
		});
	};
	const show = (elements) => showHide(elements, true);
	const hide = (elements) => showHide(elements, false);

	// .data( key ): the data-* attribute, converted as jQuery does ("12" is 12,
	// "true" is true, JSON is parsed).
	const dataOf = (element, key) => {
		if (!element || 1 !== element.nodeType) {
			return undefined;
		}
		const data = element.getAttribute('data-' + key.replace(/[A-Z]/g, '-$&').toLowerCase());
		if ('string' !== typeof data) {
			return undefined;
		}
		if ('true' === data) {
			return true;
		}
		if ('false' === data) {
			return false;
		}
		if ('null' === data) {
			return null;
		}
		if (data === +data + '') {
			return +data;
		}
		if (/^(?:\{[\w\W]*\}|\[[\w\W]*\])$/.test(data)) {
			try {
				return JSON.parse(data);
			} catch (error) {
				return data;
			}
		}
		return data;
	};
	// .attr( name, value ): an undefined value sets nothing.
	const setAttr = (elements, name, value) => {
		if (undefined === value) {
			return;
		}
		toArray(elements).forEach((element) => element.setAttribute(name, value));
	};
	// .val() of a select: null when its chosen option is disabled.
	const selectValue = (select) => {
		const options = select.options;
		const index = select.selectedIndex;
		const one = 'select-one' === select.type;
		const values = one ? null : [];
		const max = one ? index + 1 : options.length;
		for (let i = index < 0 ? max : (one ? index : 0); i < max; i++) {
			const option = options[i];
			if ((option.selected || i === index) && !option.disabled && (!option.parentNode.disabled || 'OPTGROUP' !== option.parentNode.nodeName)) {
				if (one) {
					return option.value;
				}
				values.push(option.value);
			}
		}
		return values;
	};

	// .val() of an option (undefined without one).
	const optionValue = (option) => (option ? option.value : undefined);

	// Measurements, as jQuery takes them: fractional, and by the box the call names.
	// $(window).width().
	const viewportWidth = () => document.documentElement.clientWidth;
	const cssExpand = ['Top', 'Right', 'Bottom', 'Left'];
	const cssPx = (styles, prop) => parseFloat(styles[prop]) || 0;
	const boxModelAdjustment = (element, dimension, box, isBorderBox, styles, computedVal) => {
		let i = 'width' === dimension ? 1 : 0;
		let extra = 0;
		let delta = 0;
		let marginDelta = 0;
		if (box === (isBorderBox ? 'border' : 'content')) {
			return 0;
		}
		for (; i < 4; i += 2) {
			if ('margin' === box) {
				marginDelta += cssPx(styles, 'margin' + cssExpand[i]);
			}
			if (!isBorderBox) {
				delta += cssPx(styles, 'padding' + cssExpand[i]);
				if ('padding' !== box) {
					delta += cssPx(styles, 'border' + cssExpand[i] + 'Width');
				} else {
					extra += cssPx(styles, 'border' + cssExpand[i] + 'Width');
				}
			} else {
				if ('content' === box) {
					delta -= cssPx(styles, 'padding' + cssExpand[i]);
				}
				if ('margin' !== box) {
					delta -= cssPx(styles, 'border' + cssExpand[i] + 'Width');
				}
			}
		}
		if (!isBorderBox && computedVal >= 0) {
			delta += Math.max(0, Math.ceil(element['offset' + dimension[0].toUpperCase() + dimension.slice(1)] - computedVal - delta - extra - 0.5)) || 0;
		}
		return delta + marginDelta;
	};
	const getWidthOrHeight = (element, dimension, extra) => {
		const styles = getComputedStyle(element);
		const offsetProp = 'offset' + dimension[0].toUpperCase() + dimension.slice(1);
		let isBorderBox = !!extra && 'border-box' === styles.boxSizing;
		let valueIsBorderBox = isBorderBox;
		let val = styles[dimension];
		if ('' === val && !element.isConnected) {
			val = element.style[dimension];
		}
		if (/^[+-]?(?:\d*\.|)\d+(?:[eE][+-]?\d+|)(?!px)[a-z%]+$/i.test(val)) {
			if (!extra) {
				return parseFloat(val) || 0;
			}
			val = 'auto';
		}
		if (('auto' === val || (!parseFloat(val) && 'inline' === styles.display)) && element.getClientRects().length) {
			isBorderBox = 'border-box' === styles.boxSizing;
			valueIsBorderBox = offsetProp in element;
			if (valueIsBorderBox) {
				val = element[offsetProp];
			}
		}
		val = parseFloat(val) || 0;
		return val + boxModelAdjustment(element, dimension, extra || (isBorderBox ? 'border' : 'content'), valueIsBorderBox, styles, val);
	};
	// extra: 'content' (.width()), 'padding' (.innerWidth()), 'border'
	// (.outerWidth()), 'margin' (.outerWidth( true )). Undefined without an element.
	const dimensionOf = (element, dimension, extra) => {
		if (!element || 1 !== element.nodeType) {
			return undefined;
		}
		const display = getComputedStyle(element).display;
		if (/^(none|table(?!-c[ea]).+)/.test(display) && (!element.getClientRects().length || !element.getBoundingClientRect().width)) {
			// Measure a display: none element as a hidden block, as jQuery does.
			const swap = { position: 'absolute', visibility: 'hidden', display: 'block' };
			const old = {};
			Object.keys(swap).forEach((name) => {
				old[name] = element.style[name];
				element.style[name] = swap[name];
			});
			const value = getWidthOrHeight(element, dimension, extra);
			Object.keys(swap).forEach((name) => {
				element.style[name] = old[name];
			});
			return value;
		}
		return getWidthOrHeight(element, dimension, extra);
	};
	const widthOf = (element) => dimensionOf(element, 'width', 'content');
	const heightOf = (element) => dimensionOf(element, 'height', 'content');
	const innerHeightOf = (element) => dimensionOf(element, 'height', 'padding');
	const outerWidthOf = (element) => dimensionOf(element, 'width', 'border');
	// .offset(): undefined without an element.
	const offsetOf = (element) => {
		if (!element) {
			return undefined;
		}
		if (!element.getClientRects().length) {
			return { top: 0, left: 0 };
		}
		const rect = element.getBoundingClientRect();
		return { top: rect.top + window.pageYOffset, left: rect.left + window.pageXOffset };
	};
	// .position(): undefined without an element.
	const positionOf = (element) => {
		if (!element) {
			return undefined;
		}
		const styles = getComputedStyle(element);
		let offset;
		let parentOffset = { top: 0, left: 0 };
		if ('fixed' === styles.position) {
			offset = element.getBoundingClientRect();
		} else {
			offset = offsetOf(element);
			let offsetParent = element.offsetParent || document.documentElement;
			while (offsetParent && (offsetParent === document.body || offsetParent === document.documentElement) && 'static' === getComputedStyle(offsetParent).position) {
				offsetParent = offsetParent.parentNode;
			}
			if (offsetParent && offsetParent !== element && 1 === offsetParent.nodeType) {
				const parentStyles = getComputedStyle(offsetParent);
				parentOffset = offsetOf(offsetParent);
				parentOffset.top += cssPx(parentStyles, 'borderTopWidth');
				parentOffset.left += cssPx(parentStyles, 'borderLeftWidth');
			}
		}
		return {
			top: offset.top - parentOffset.top - cssPx(styles, 'marginTop'),
			left: offset.left - parentOffset.left - cssPx(styles, 'marginLeft'),
		};
	};

	// HTML: $( html )[0] (parsed in this document, so its images start loading as
	// before), and .append( html ) / .prepend( html ) on each element.
	const parseHTML = (html) => {
		const holder = document.createElement('div');
		holder.innerHTML = html;
		return holder.firstChild;
	};
	const insertHTML = (elements, position, html) => toArray(elements).forEach((element) => element.insertAdjacentHTML(position, html));
	// .appendTo() / .prependTo() several targets: the node goes into the last one,
	// copies into the others.
	const insertInto = (node, targets, prepend) => {
		const list = toArray(targets);
		list.forEach((target, index) => {
			const item = index === list.length - 1 ? node : node.cloneNode(true);
			if (prepend) {
				target.insertBefore(item, target.firstChild);
			} else {
				target.appendChild(item);
			}
		});
	};
	// .animate(), .fadeIn() and .fadeOut(): one queue per element, swing easing,
	// a shared frame loop that runs its first step at once, and jQuery's
	// show/hide handling (display and inline opacity restored at the end).
	const fxQueues = new WeakMap();
	const fxTimers = [];
	let fxInProgress = false;
	const swing = (p) => 0.5 - Math.cos(p * Math.PI) / 2;
	const fxTick = () => {
		for (let i = 0; i < fxTimers.length; i++) {
			const timer = fxTimers[i];
			if (!timer() && fxTimers[i] === timer) {
				fxTimers.splice(i--, 1);
			}
		}
		if (!fxTimers.length) {
			fxInProgress = false;
		}
	};
	const fxSchedule = () => {
		if (fxInProgress) {
			if (false === document.hidden && window.requestAnimationFrame) {
				window.requestAnimationFrame(fxSchedule);
			} else {
				window.setTimeout(fxSchedule, 13);
			}
			fxTick();
		}
	};
	const fxTimer = (timer) => {
		fxTimers.push(timer);
		if (!fxInProgress) {
			fxInProgress = true;
			fxSchedule();
		}
	};
	const fxDequeue = (element) => {
		const queue = fxQueues.get(element) || [];
		let fn = queue.shift();
		if ('inprogress' === fn) {
			fn = queue.shift();
		}
		if (fn) {
			queue.unshift('inprogress');
			fn(() => fxDequeue(element));
		}
	};
	const fxCur = (element, prop) => {
		if ('scrollTop' === prop || 'scrollLeft' === prop) {
			return element[prop];
		}
		const result = 'height' === prop || 'width' === prop ? dimensionOf(element, prop, '') : parseFloat(getComputedStyle(element)[prop]);
		return !result ? 0 : result;
	};
	const fxSet = (element, prop, now) => {
		if ('scrollTop' === prop || 'scrollLeft' === prop) {
			if (element.nodeType && element.parentNode) {
				element[prop] = now;
			}
			return;
		}
		setStyle(element, prop, now + (unitlessCss.includes(prop) ? '' : 'px'));
	};
	const runAnimation = (element, props, duration, onDone) => {
		const style = element.style;
		const hidden = 1 === element.nodeType && isHiddenWithinTree(element);
		const orig = {};
		const plain = {};
		const doneCallbacks = [];
		const tweens = [];
		Object.keys(props).forEach((prop) => {
			const value = props[prop];
			if ('show' === value || 'hide' === value) {
				// Showing a shown element or hiding a hidden one does nothing.
				if (value !== (hidden ? 'hide' : 'show')) {
					orig[prop] = style[prop];
				}
			} else {
				plain[prop] = value;
			}
		});
		if (Object.keys(plain).length || Object.keys(orig).length) {
			if ('height' in props || 'width' in props) {
				const overflow = [style.overflow, style.overflowX, style.overflowY];
				style.overflow = 'hidden';
				doneCallbacks.push(() => {
					style.overflow = overflow[0];
					style.overflowX = overflow[1];
					style.overflowY = overflow[2];
				});
			}
			Object.keys(orig).forEach((prop, index) => {
				if (0 === index) {
					if (hidden) {
						show(element);
					}
					doneCallbacks.push(() => {
						if (!hidden) {
							hide(element);
						}
						Object.keys(orig).forEach((name) => setStyle(element, name, orig[name]));
					});
				}
				const start = fxCur(element, prop);
				tweens.push(hidden ? { prop, start: 0, end: start } : { prop, start, end: 0 });
			});
			Object.keys(plain).forEach((prop) => {
				tweens.push({ prop, start: fxCur(element, prop), end: +plain[prop] });
			});
		}
		const startTime = Date.now();
		fxTimer(() => {
			const remaining = Math.max(0, startTime + duration - Date.now());
			const percent = 1 - (remaining / duration || 0);
			const eased = duration ? swing(percent) : percent;
			tweens.forEach((tween) => fxSet(element, tween.prop, (tween.end - tween.start) * eased + tween.start));
			if (percent < 1 && tweens.length) {
				return remaining;
			}
			doneCallbacks.forEach((callback) => callback());
			onDone();
			return false;
		});
	};
	// complete runs once per element, as in jQuery.
	const animate = (elements, props, duration = 400, complete = null) => {
		toArray(elements).forEach((element) => {
			let queue = fxQueues.get(element);
			if (!queue) {
				queue = [];
				fxQueues.set(element, queue);
			}
			queue.push((next) => runAnimation(element, props, duration, () => {
				if (complete) {
					complete.call(element);
				}
				next();
			}));
			if ('inprogress' !== queue[0]) {
				fxDequeue(element);
			}
		});
	};
	const fadeIn = (elements) => animate(elements, { opacity: 'show' });
	const fadeOut = (elements) => animate(elements, { opacity: 'hide' });

	/*
	 * Events, kept the way jQuery kept them: namespaced on()/off() ('click.ns'),
	 * off() without a namespace removes this script's handlers of the element,
	 * delegated handlers run per matching element from the target up (a handler
	 * runs once for each match), and handlers get a jQuery-like event whose
	 * currentTarget stays set after the event (debounced handlers read it later).
	 */
	const eventStore = new WeakMap();
	const splitTypes = (types) => classTokens(types).map((event) => {
		const parts = event.split('.');
		return { type: parts[0], ns: parts.slice(1).join('.') };
	});
	const createEvent = (src, target) => {
		let defaultPrevented = !!src.defaultPrevented;
		let propagationStopped = false;
		const eventTarget = target || src.target;
		return {
			originalEvent: src,
			type: src.type,
			target: eventTarget && 3 === eventTarget.nodeType ? eventTarget.parentNode : eventTarget,
			relatedTarget: src.relatedTarget,
			currentTarget: null,
			button: src.button,
			preventDefault() {
				defaultPrevented = true;
				if (src.preventDefault) {
					src.preventDefault();
				}
			},
			stopPropagation() {
				propagationStopped = true;
				if (src.stopPropagation) {
					src.stopPropagation();
				}
			},
			isDefaultPrevented: () => defaultPrevented,
			isPropagationStopped: () => propagationStopped,
		};
	};
	// Run an element's handlers for an event in jQuery's order: delegated ones
	// for each matching element from the target up, then the direct ones.
	const dispatchHandlers = (root, handlers, event) => {
		const delegated = handlers.filter((handleObj) => handleObj.selector);
		const direct = handlers.filter((handleObj) => !handleObj.selector);
		const queue = [];
		let cur = event.target;
		if (delegated.length && cur && cur.nodeType && !('click' === event.type && event.button >= 1)) {
			for (; cur !== root; cur = cur.parentNode || root) {
				if (1 === cur.nodeType && !('click' === event.type && true === cur.disabled)) {
					const element = cur;
					const matched = delegated.filter((handleObj) => element.matches(handleObj.selector));
					if (matched.length) {
						queue.push({ elem: element, handlers: matched });
					}
				}
			}
		}
		if (direct.length) {
			queue.push({ elem: root, handlers: direct });
		}
		for (let i = 0; i < queue.length && !event.isPropagationStopped(); i++) {
			event.currentTarget = queue[i].elem;
			queue[i].handlers.forEach((handleObj) => {
				if (false === handleObj.handler.call(queue[i].elem, event)) {
					event.preventDefault();
					event.stopPropagation();
				}
			});
		}
	};
	const nativeHandlers = (target, type) => {
		const store = eventStore.get(target);
		return store ? store.handlers.filter((handleObj) => handleObj.type === type && !handleObj.proxy) : [];
	};
	// Add or drop the one native listener per event type, as jQuery does.
	const syncListeners = (target) => {
		const store = eventStore.get(target);
		const types = new Set(store.handlers.filter((handleObj) => !handleObj.proxy).map((handleObj) => handleObj.type));
		Object.keys(store.listeners).forEach((type) => {
			if (!types.has(type)) {
				target.removeEventListener(type, store.listeners[type]);
				delete store.listeners[type];
			}
		});
		types.forEach((type) => {
			if (!store.listeners[type]) {
				store.listeners[type] = (e) => dispatchHandlers(target, nativeHandlers(target, type), createEvent(e));
				target.addEventListener(type, store.listeners[type]);
			}
		});
	};
	/**
	 * Bind a handler: on( targets, 'click.ns', selector or null, handler ).
	 *
	 * With `bridged`, the event can also come from WooCommerce, a theme or
	 * another plugin through jQuery's .trigger(), which addEventListener never
	 * sees: the handler is bound with the page's jQuery when there is one
	 * (WooCommerce loads it; jQuery's handler also gets the browser's events),
	 * natively otherwise. This script does not depend on jQuery.
	 */
	const on = (targets, types, selector, handler, bridged = false) => {
		toArray(targets).forEach((target) => {
			let store = eventStore.get(target);
			if (!store) {
				store = { handlers: [], listeners: {} };
				eventStore.set(target, store);
			}
			splitTypes(types).forEach(({ type, ns }) => {
				// mouseenter and mouseleave are the browser's own events (jQuery emulated
				// them with mouseover/mouseout): xZoom's synthetic close dispatches a
				// bubbling mouseleave that the gallery's handlers must still get.
				const handleObj = { type, ns, selector: selector || undefined, handler };
				if (bridged && window.jQuery) {
					handleObj.proxy = function (event) {
						return handler.call(this, event);
					};
					handleObj.jqType = type + (ns ? '.' + ns : '');
					if (handleObj.selector) {
						window.jQuery(target).on(handleObj.jqType, handleObj.selector, handleObj.proxy);
					} else {
						window.jQuery(target).on(handleObj.jqType, handleObj.proxy);
					}
				}
				store.handlers.push(handleObj);
			});
			syncListeners(target);
		});
	};
	// Unbind: off( targets ), off( targets, 'click.ns' ), off( targets, '.ns' ) or
	// off( targets, 'click.ns', selector ) (only the handlers bound with that selector).
	const off = (targets, types, selector) => {
		toArray(targets).forEach((target) => {
			const store = eventStore.get(target);
			if (!store) {
				return;
			}
			const wanted = undefined === types ? [{ type: '', ns: '' }] : splitTypes(types);
			wanted.forEach(({ type, ns }) => {
				store.handlers = store.handlers.filter((handleObj) => {
					if ((type && handleObj.type !== type) || (ns && handleObj.ns !== ns) || (selector && handleObj.selector !== selector)) {
						return true;
					}
					if (handleObj.proxy && window.jQuery) {
						if (handleObj.selector) {
							window.jQuery(target).off(handleObj.jqType, handleObj.selector, handleObj.proxy);
						} else {
							window.jQuery(target).off(handleObj.jqType, handleObj.proxy);
						}
					}
					return false;
				});
			});
			syncListeners(target);
		});
	};
	// jQuery( fn ): once the DOM is ready, on a later task, as jQuery 3 runs it.
	const onDomReady = (fn) => {
		if ('loading' === document.readyState) {
			document.addEventListener('DOMContentLoaded', () => setTimeout(fn));
		} else {
			setTimeout(fn);
		}
	};

	class WooGallerySlider {
		constructor() {
			// Remove any existing event listeners before initializing.
			this.unbindAllEvents();
			// Cache DOM elements
			this.gallery = qs('#wpgs-gallery');
			this.carousel = qs('.wcgs-carousel', this.gallery);
			this.window = window;
			this.document = document;
			this.players = new Map();
			this.settings = wcgs_object.wcgs_settings = withSettingDefaults(wcgs_object.wcgs_settings);
			this.device = wcgsDevices.start(this.settings);
			this.publicUrl = wcgs_object.wcgs_public_url;
			this.spswiperLoaded = false;
			this.videoJsLoaded = false;
			this.fancyLoaded = false;
			this.zoomLoaded = false;
			this.wcgsFancybox = null;
			this.lazyAttr = 'loading="lazy"';
			this.spswiper = {
				thumb: null,
				gallery: null
			};
			this.gallery_w = 100;
			this.state = {
				isMobileDevice: false,
				prevWindowWidth: 1200,
				slidesPerView: 1,
				slideSpaceBetween: 1,
				isHideThumbLayout: false,
				videoOnlyPopup: true,
				videoPresentation: 'in_gallery',
				isPreloader: false,
				iconPosition: 'top_right',
				lightboxIcon: 'search',
				// The video play icon sits in the middle of the slides.
				video_icon_position: 'middle',
				lastVariationActive: {},
			};
			this.setupInitialState();
			// Event handler storage.
			this.eventHandlers = {
				resize: null,
				scroll: null,
				click: null,
				variation: null
			};
			this.init();
		}
		init() {
			this.setupResponsiveLayout();
			const width = this.calculateGalleryWidth();
			this.setGalleryWidth(width);
			if (this.state.isPreloader) {
				this.initializePreloader();
			}
			// A variation restored by the browser builds (and starts) its own gallery.
			// The variation fields come from the theme and swatch plugins: whatever
			// they hold, the gallery still starts.
			let rebuilt = false;
			try {
				rebuilt = this.showRestoredVariation();
			} catch (error) {
				rebuilt = false;
			}
			if (!rebuilt) {
				this.initializeGallery();
			}

			this.bindEvents();
			if (this.state.isPreloader) {
				this.removePreloader();
			}
		}
		unbindAllEvents() {
			// Unbind all previous event listeners (this script's: jQuery's .off()
			// here also dropped other scripts' jQuery handlers on these elements).
			off(document, 'click.wcgsGallery');
			off(window, 'resize.wcgsGallery scroll.wcgsGallery');
			off(document, 'change.wcgsVariation');
			off(qsa('.wcgs-carousel'));
			off(qsa('.gallery-navigation-carousel-wrapper'));
		}

		setupInitialState() {
			this.state.isHideThumbLayout = this.settings.gallery_layout == 'hide_thumb';
			this.state.videoOnlyPopup = this.settings.video_popup_place != 'inline';
			this.state.videoPresentation = this.getVideoPresentation();
			this.state.isPreloader = this.settings.preloader == '1';
			this.state.iconPosition = this.settings.lightbox_icon_position || 'top_right';
			const lightboxIcon = this.settings.lightbox_icon || 'search';
			this.state.lightboxIcon = this.getLightboxIcon(lightboxIcon);
			const windowWidth = viewportWidth();
			this.state.isMobileDevice = windowWidth < 768;
			this.state.prevWindowWidth = windowWidth;
			this.lazyAttr = this.settings.wcgs_image_lazy_load && this.settings.wcgs_image_lazy_load == 'ondemand' ? 'loading="lazy"' : '';
		}
		getLightboxIcon = (icon) => {
			const iconMapping = {
				'search-plus': 'zoom-in-1',
			};
			return iconMapping[icon] || icon;
		};

		initializePreloader() {
			if (this.state.isPreloader) {
				if (!qsa('.wcgs-gallery-preloader').length) {
					insertHTML(this.gallery, 'beforeend', `<div class="wcgs-gallery-preloader"></div>`);
				}
				if (qsa('.wcgs-gallery-preloader', this.gallery).length) {
					// Every preload style shows the loading gallery under the spinner
					// (CSS): Normal through the preloader's white veil.
					let slideHeight = this.getMaxImageHeight();
					css(qsa('.wcgs-gallery-preloader'), {
						'height': slideHeight
					});
				}
			}
		}
		initializeGallery() {
			this.setupResponsiveLayout();
			wpgspimagesLoaded(qsa('.wcgs-carousel', this.gallery)).then(() => {
				this.calculateGalleryHeights();
				this.initializeComponents();
			});
			if (!this.state.videoOnlyPopup) {
				this.checkYouTubeAPIReady();
			}
		}
		setupResponsiveLayout() {
			const wcgs_img_count = qsa('.wcgs-carousel .wcgs-slider-image', this.gallery).length;
			if (wcgs_img_count == 1 || this.settings.gallery_layout == 'hide_thumb') {
				this.initializeHideThumbLayout();
				css(qsa('.wcgs-carousel', this.gallery), 'width', '100%');
				if (wcgs_img_count == 1) {
					hide(qsa(".wcgs-spswiper-arrow", this.gallery));
				} else {
					show(qsa(".wcgs-spswiper-arrow", this.gallery));
				}
			} else {
				show(qsa(".wcgs-spswiper-arrow", this.gallery));
				show(qsa('.gallery-navigation-carousel, .gallery-navigation-carousel-wrapper', this.gallery));
			}
		}
		initializeComponents() {
			this.checkSPSwiperAPIReady();
			if (this.isZoomEnabled()) {
				this.checkZoomAPIReady();
			}
			this.checkFancyboxReady();
			this.initializeVideoFeatures();
			this.addGrayscale();
		}
		// The hover zoom runs on small screens (below 480px) only with "Zoom on Mobile".
		isZoomEnabled() {
			return this.settings.zoom == '1' && (this.settings.mobile_zoom == '1' || viewportWidth() >= 480);
		}
		initializeSPSwiperScript() {
			const spswiperScriptId = 'wcgs-swiper-js';
			// Check if script is already added.
			if (!document.getElementById(spswiperScriptId)) {
				const tag = document.createElement('script');
				tag.src = this.publicUrl + 'js/swiper.min.js';
				tag.id = spswiperScriptId;
				tag.defer = true;
				const firstScript = document.getElementsByTagName('script')[0];
				firstScript.parentNode.insertBefore(tag, firstScript);
			}
		}

		checkSPSwiperAPIReady() {
			// Check if the spswiper is already loaded.
			if (typeof SPSwiper == 'function') {
				this.spswiperLoaded = true;
				this.initializeSliderGallery();
				return;
			}
			const checkInterval = setInterval(() => {
				this.initializeSPSwiperScript();
				if (typeof SPSwiper == 'function') {
					clearInterval(checkInterval);
					this.spswiperLoaded = true;
					this.initializeSliderGallery();
				}
			}, 300);
			// Prevent infinite checking.
			setTimeout(() => {
				clearInterval(checkInterval);
				if (!this.spswiperLoaded) {
					console.log('SPSwiper script failed to load');
				}
			}, 10000);
		}
		initializeSliderGallery() {
			this.initializeThumbnailSlider();
			this.initializeMainSlider();
			this.navigationArrowsVisibility();
			this.handleAutoplayEvents();
			this.AddLightboxIcon();
		}
		calculateGalleryWidth() {
			let gallery_w = this.settings.gallery_width;
			const windowWidth = viewportWidth();
			const wcgs_product_wrapper = wcgs_object.wcgs_product_wrapper;
			// The wcgs_product_wrapper filter's selector; one only jQuery understood finds nothing now.
			let wrapperElement = null;
			try {
				wrapperElement = wcgs_product_wrapper ? qs(wcgs_product_wrapper) : null;
			} catch (error) {
				wrapperElement = null;
			}
			let woocommerce_single_wrapper_width = widthOf(wrapperElement);
			let gallery_parent_product_width = widthOf(parentOf(this.gallery));
			let woocommerce_single_product_width = gallery_parent_product_width > woocommerce_single_wrapper_width ? woocommerce_single_wrapper_width : gallery_parent_product_width;
			var widthUnit = "%";
			// Special handling for Flatsome theme.
			if (hasClass(document.body, 'theme-flatsome')) {
				woocommerce_single_product_width = widthOf(qs('.single-product .product .row.content-row'));
			}

			// Handle vertical/hide thumb layouts.
			if (this.settings.gallery_layout == 'vertical' ||
				this.settings.gallery_layout == 'vertical_right' ||
				this.settings.gallery_layout == 'hide_thumb' ||
				gallery_w > 100) {
				gallery_w = ((gallery_w * woocommerce_single_product_width) / 100);
				// Specific width in pixel for desktop.
				if (this.settings.gallery_width > 100) {
					gallery_w = this.settings.gallery_width;
				}
			}
			// Hestia theme support.
			if (parentsOf(this.gallery, '.hestia-product-image-wrap').length) {
				const gallery_hestia_width = widthOf(parentsOf(qsa('.wcgs-wcgs-woocommerce-product-gallery'), '.hestia-product-image-wrap')[0]);
				if (typeof gallery_hestia_width == "number") {
					gallery_w = gallery_hestia_width;
				}
			}
			// Divi builder width issue.
			if (hasClass(document.body, 'et_divi_builder') || hasClass(document.body, 'theme-Divi')) {
				// The first column (:has(#wpgs-gallery)) that holds the gallery.
				const gallery_divi_width = widthOf(qsa('.et-db #et-boc .et-l .et_pb_row .et_pb_column').find((column) => column.querySelector('#wpgs-gallery')));
				if (typeof gallery_divi_width == "number") {
					gallery_w = gallery_divi_width;
				}
			}

			if (!qs('#wpgs-gallery ~ .summary')) {
				const gallery_width = outerWidthOf(parentOf(qs('#wpgs-gallery')));
				if (gallery_width && typeof gallery_width === "number") {
					gallery_w = gallery_width;
				}
			}

			// Responsive widths
			const responsiveWidth = this.settings.gallery_responsive_width || settingDefaults.gallery_responsive_width;
			if (windowWidth < 992) {
				if (responsiveWidth.width > 0) {
					gallery_w = responsiveWidth.width;
					widthUnit = responsiveWidth.unit;
				}
			}
			if (windowWidth < 768) {
				gallery_w = responsiveWidth.height;
				widthUnit = responsiveWidth.unit;
			}
			if (windowWidth < 480) {
				gallery_w = responsiveWidth.height2;
				widthUnit = responsiveWidth.unit;
			}
			if (widthUnit == 'em') {
				gallery_w = this.emToPx(gallery_w);
			}
			this.gallery_w = gallery_w;
			return gallery_w;
		}
		emToPx(em) {
			// Fallback methods
			var fontSize =
				document.documentElement.style.fontSize ||
				window.getComputedStyle(document.documentElement).fontSize ||
				'16px';
			return em * parseFloat(fontSize);
		}
		setGalleryWidth(width) {
			let widthUnit = '%';
			const isVerticalLayout = this.settings.gallery_layout == 'vertical' ||
				this.settings.gallery_layout == 'vertical_right';
			const needsPixelWidth = isVerticalLayout || this.settings.gallery_layout == 'hide_thumb' || width > 100;
			if (needsPixelWidth) {
				widthUnit = 'px';
				let currentGLWidth = outerWidthOf(parentOf(this.gallery));
				width = currentGLWidth > width ? width : currentGLWidth;
				css(this.gallery, "max-width", '100%');
			}
			// Set gallery width.
			css(this.gallery, 'minWidth', 'auto');
			css(this.gallery, 'width', width + widthUnit);

			const wcgs_img_count = qsa('.wcgs-carousel .wcgs-slider-image', this.gallery).length;
			if (wcgs_img_count == 1 || this.settings.gallery_layout == 'hide_thumb') {
				this.initializeHideThumbLayout();
				css(qsa('.wcgs-carousel', this.gallery), 'width', '100%');
				if (wcgs_img_count == 1) {
					hide(qsa(".wcgs-spswiper-arrow", this.gallery));
				} else {
					show(qsa(".wcgs-spswiper-arrow", this.gallery));
				}
			} else {
				show(qsa('.gallery-navigation-carousel, .gallery-navigation-carousel-wrapper', this.gallery));
			}
			this.updateSummaryWidth(width, widthUnit);
		}
		updateSummaryWidth(galleryWidth, widthUnit) {
			let summaryWidth;
			if (widthUnit == '%') {
				summaryWidth = (100 - galleryWidth);
				summaryWidth = summaryWidth > 20 ? `calc(${summaryWidth}% - 50px)` : '';
			} else {
				const parentWrapper = parentOf(qs('#wpgs-gallery'));
				const parentWidth = widthOf(parentWrapper);
				summaryWidth = this.calculateSummaryWidth(parentWidth, galleryWidth, widthUnit);
			}
			css(qsa('#wpgs-gallery ~ .summary'), 'maxWidth', summaryWidth);
		}

		AddLightboxIcon() {
			if (this.settings.lightbox != '1') return;
			if (!qsa('#wpgs-gallery .wcgs-carousel > .wcgs-lightbox').length) {
				insertHTML(qsa('#wpgs-gallery .wcgs-carousel'), 'afterbegin', `
				<button class="wcgs-lightbox grid-lightbox ${this.state.iconPosition}" aria-label="${escAttr(wcgsI18n('lightbox', 'Open lightbox'))}"><span class="sp-wgsp-icon-${this.state.lightboxIcon}"></span></button>`);
			}
		}
		calculateSummaryWidth(parentWidth, galleryWidth, widthUnit) {
			if (parentWidth > (widthOf(qs('#wpgs-gallery')) + 100)) {
				const summaryWidth = parentWidth - galleryWidth;
				if (summaryWidth > 150) {
					return (summaryWidth - 50) + widthUnit;
				}
			}
			return '';
		}
		initializeHideThumbLayout() {
			// Set full width for the carousel when thumbnails are hidden.
			css(qsa('.wcgs-carousel', this.gallery), 'width', '100%');
			// Hide the thumbnail navigation.
			hide(qsa('.gallery-navigation-carousel, .gallery-navigation-carousel-wrapper', this.gallery));
		}
		calculateGalleryHeights() {
			const wcgs_img_count = qsa('.gallery-navigation-carousel .wcgs-thumb', this.gallery).length;
			const vertical_thumbs_width = this.settings.vertical_thumbs_width || 20;
			let currentGLWidth = outerWidthOf(parentOf(this.gallery));
			this.gallery_w = currentGLWidth > this.gallery_w ? this.gallery_w : currentGLWidth;
			const vertical_thumb_width = (this.gallery_w / 100) * vertical_thumbs_width;
			const thumbnails_space = (this.settings.thumbnails_sliders_space && this.settings.thumbnails_sliders_space.width) ? this.settings.thumbnails_sliders_space.width : 6;
			if (this.settings.gallery_layout == 'horizontal' || this.settings.gallery_layout == 'horizontal_top') {
				this.handleHorizontalLayout();
			} else if (this.settings.gallery_layout == 'hide_thumb') {
				css(qsa('.wcgs-carousel', this.gallery), 'width', this.gallery_w);
				// Vertical slides need the carousel height too (measured at the width above).
				this.handleHorizontalLayout();
			} else {
				this.handleVerticalLayout(wcgs_img_count, vertical_thumb_width, thumbnails_space);
				setTimeout(() => {
					this.handleVerticalLayout(wcgs_img_count, vertical_thumb_width, thumbnails_space);
				}, 600);
			}
		}

		handleHorizontalLayout() {
			if (this.settings.slide_orientation == 'vertical') {
				let maxHeight = this.getMaxImageHeight();
				// A vertical Swiper sizes slides from the container height; without one,
				// the container grows to all slides stacked and each slide gets that height.
				css(qsa('.wcgs-carousel', this.gallery), 'height', maxHeight);
				css(qsa('.wcgs-carousel .spswiper-slide', this.gallery), 'minHeight', maxHeight);
				css(qsa('.wcgs-carousel .spswiper-slide', this.gallery), {
					"display": "flex",
					"justify-content": "center",
					"align-items": "center",
				});
			}
		}

		handleVerticalLayout(wcgs_img_count, vertical_thumb_width, thumbnails_space) {
			if (wcgs_img_count <= 1) return;
			const vertical_gap = (this.settings.thumbnails_sliders_space && this.settings.thumbnails_sliders_space.height) ? this.settings.thumbnails_sliders_space.height : 6;
			let currentGLWidth = outerWidthOf(parentOf(this.gallery));
			this.gallery_w = currentGLWidth > this.gallery_w ? this.gallery_w : currentGLWidth;
			// Set carousel width.
			css(qsa('.wcgs-carousel.spswiper', this.gallery), {
				'maxWidth': this.gallery_w - vertical_thumb_width - vertical_gap,
				'width': this.gallery_w - vertical_thumb_width - vertical_gap
			});
			// Size the thumbnail column before measuring: until it has its width, the
			// row's flexbox can shrink the slider (and its images) far below the width
			// set above, and the heights measured from them come out too small.
			const nav = qsa('.gallery-navigation-carousel-wrapper', this.gallery);
			css(nav, 'width', vertical_thumb_width);
			// Calculate and set heights.
			const maxHeight = this.getMaxImageHeight();
			if (this.settings.slide_orientation == 'vertical') {
				css(qsa('.wcgs-carousel .spswiper-slide, .wcgs-carousel', this.gallery), 'minHeight', maxHeight);
			}
			css(nav, 'maxHeight', maxHeight);

			// Center the images vertically (the images are never hard-cropped).
			addClass(qsa('.wcgs-carousel'), 'vertically-center');
			// Set slide height.
			css(qsa('.wcgs-carousel .spswiper-slide, .wcgs-carousel', this.gallery), 'height', maxHeight);
		}

		getMaxImageHeight() {
			let maxHeight = 0;
			qsa('.wcgs-carousel img', this.gallery).forEach(function (img) {
				// Check if height is set in attributes.
				if (img.getAttribute('height') && img.getAttribute('width')) {
					const attrWidth = parseInt(img.getAttribute('width'), 10);
					const attrHeight = parseInt(img.getAttribute('height'), 10);

					if (attrWidth && attrHeight) {
						const ratio = attrHeight / attrWidth;
						const actualWidth = widthOf(img); // Rendered width on screen.
						const estimatedHeight = actualWidth * ratio;
						if (estimatedHeight > maxHeight) {
							maxHeight = estimatedHeight;
						}
					}
				} else {
					if (innerHeightOf(img) > maxHeight) {
						maxHeight = innerHeightOf(img);
					}
				}
			});
			return maxHeight;
		}

		initializeYouTubeAPI() {
			const youtubeScriptId = 'youtube-api';
			if (!document.getElementById(youtubeScriptId)) {
				const tag = document.createElement('script');
				tag.src = 'https://www.youtube.com/iframe_api';
				tag.id = youtubeScriptId;
				const firstScript = document.getElementsByTagName('script')[0];
				firstScript.parentNode.insertBefore(tag, firstScript);
			}
		}

		checkYouTubeAPIReady() {
			const checkInterval = setInterval(() => {
				if (qsa('.wcgs-slider-image .wcgs-youtube-video', this.gallery).length > 0) {
					this.initializeYouTubeAPI();
					if (typeof YT == 'object' && typeof YT.Player == 'function') {
						clearInterval(checkInterval);
						this.initializeVideos();
					}
				} else {
					this.initializeVideos();
					clearInterval(checkInterval);
				}
			}, 300);
			setTimeout(() => {
				clearInterval(checkInterval);
			}, 5000);
		}

		// Inline videos play on a click of their play icon.
		initializeVideos() {
			let youtubeIndex = 0;
			qsa('.wcgs-carousel  .wcgs-slider-image .wcgs-video-icon-wrapper', this.gallery).forEach((iconWrapper) => {
				css(findAll(iconWrapper.closest('.wcgs-iframe-wrapper'), 'img'), 'visibility', 'visible');
				on(iconWrapper, 'click', null, (e) => {
					e.preventDefault();
					const videoWrapper = iconWrapper.closest('.wcgs-iframe-wrapper');
					const videoElement = findAll(videoWrapper, '.wcgs-youtube-video');
					if (videoElement.length > 0 && typeof YT == 'object' && typeof YT.Player == 'function') {
						const videoId = dataOf(videoElement[0], 'video-id');
						addClass(videoElement, 'initialized');
						css(findAll(videoWrapper, 'img'), 'visibility', 'hidden');
						// Set unique ID reference using YouTube-specific index
						setAttr(videoElement, 'data-unique-id', youtubeIndex);
						const uniqueId = attrOf(videoElement[0], 'data-unique-id');
						// Increment YouTube index for next YouTube video
						youtubeIndex++;
						// Initialize YouTube player.
						let wcgs_player = new YT.Player(videoElement[0], {
							videoId: videoId,
							playerVars: this.getYouTubePlayerVars(),
							events: {
								'onReady': (event) => {
									// Auto play when ready
									event.target.playVideo();

									// Hide the play icon
									fadeOut(iconWrapper);
								},
								'onStateChange': (event) => {
									if (event.data == YT.PlayerState.PLAYING) {
										announceVideoPlay(event.target.isMuted && event.target.isMuted());
									}
									// Show play icon again if video ends or is paused
									if (event.data == YT.PlayerState.ENDED || event.data == YT.PlayerState.PAUSED) {
										fadeIn(iconWrapper);
									}
								}
							}
						});
						// Store player reference.
						const player_id = videoId + uniqueId;
						this.players.set(player_id, wcgs_player);
					} else {
						css(findAll(videoWrapper, 'img'), 'visibility', 'hidden');
						const iframeData = findAll(videoWrapper, 'div.wcgs-iframe');
						if (iframeData.length > 0) {
							// Create an iframe element.
							const iframe = document.createElement('iframe');
							// Transfer data attributes to direct iframe attributes.
							iframe.className = attrOf(iframeData[0], 'class');
							iframe.src = dataOf(iframeData[0], 'src');
							iframe.width = dataOf(iframeData[0], 'width') || '100%';
							iframe.height = dataOf(iframeData[0], 'height') || '100%';
							iframe.title = dataOf(iframeData[0], 'title') || '';
							iframe.frameBorder = dataOf(iframeData[0], 'frameborder') || '0';
							iframe.allow = dataOf(iframeData[0], 'allow') || 'autoplay; fullscreen';
							iframe.allowFullscreen = true;
							// Replace the div with the iframe (copies of it for all but the last div, as jQuery did)
							iframeData.forEach((element, i) => element.replaceWith(i === iframeData.length - 1 ? iframe : iframe.cloneNode(true)));
							announceVideoPlay();
						}
					}
				});
			});
		}
		getYouTubePlayerVars() {
			return {
				controls: 1,
				modestbranding: 1,
				showinfo: 0,
				rel: 0,
				fs: 1
			};
		}

		stopVideosOnPreviousSlide(previousSlide) {
			// Handle YouTube videos specifically.
			const youtubeVideo = findAll(previousSlide, '.wcgs-youtube-video');
			if (youtubeVideo.length > 0) {
				const videoId = dataOf(youtubeVideo[0], 'video-id');
				const uniqueId = attrOf(youtubeVideo[0], 'data-unique-id');
				const player = this.players.get(videoId + uniqueId);
				if (player && typeof player.pauseVideo == 'function') {
					player.pauseVideo();
				}
			} else {
				// Check if previous slide contains videos.
				const videos = findAll(previousSlide, 'iframe, video');
				videos.forEach((video) => {
					if (video.tagName.toLowerCase() == 'video') {
						video.pause();
					} else if (video.tagName.toLowerCase() == 'iframe') {
						// Reset iframe source to stop video.
						const src = video.src;
						video.src = src;
					}
				});
			}
		}

		handleAutoplayEvents() {
			// Native mouseenter/mouseleave: xZoom's close dispatches a native mouseleave.
			if (this.settings.autoplay == '1') {
				const galleries = qsa('#wpgs-gallery');
				on(galleries, 'mouseenter', null, () => {
					if (this.spswiper.gallery && this.spswiper.gallery.autoplay) {
						this.spswiper.gallery.autoplay.stop();
					}
					if (this.spswiper.thumb && this.spswiper.thumb.autoplay && this.spswiper.thumb) {
						this.spswiper.thumb.autoplay.stop();
					}
				});
				on(galleries, 'mouseleave', null, () => {
					if (this.spswiper.gallery.autoplay && this.spswiper.gallery) {
						this.spswiper.gallery.autoplay.start();
					}
					if (this.spswiper.thumb && this.spswiper.thumb && this.spswiper.thumb.autoplay) {
						this.spswiper.thumb.autoplay.start();
					}
					this.handleMouseLeaveAutoplay();
				});
			}
		}

		handleMouseLeaveAutoplay() {
			const zoomElements = qsa('.wcgs_xzoom-source');
			on(zoomElements, 'mouseenter', null, () => {
				if (this.spswiper.gallery && this.spswiper.gallery.autoplay) {
					this.spswiper.gallery.autoplay.stop();
				}
				if (this.spswiper.thumb && this.spswiper.thumb.autoplay && this.spswiper.thumb) {
					this.spswiper.thumb.autoplay.stop();
				}
			});
			on(zoomElements, 'mouseleave', null, () => {
				if (this.spswiper.thumb && this.spswiper.gallery && this.spswiper.gallery.autoplay) {
					this.spswiper.gallery.autoplay.start();
				}
				if (this.spswiper.thumb && this.spswiper.thumb.autoplay) {
					this.spswiper.thumb.autoplay.start();
				}
			});
		}

		initializeFancyboxScript() {
			const fancyboxScriptId = 'wcgs-fancybox-js';
			// Check if the Fancybox script is already added.
			if (!document.getElementById(fancyboxScriptId)) {
				const jsTag = document.createElement('script');
				jsTag.src = this.publicUrl + 'js/fancybox-bundle.min.js';
				jsTag.id = fancyboxScriptId;
				jsTag.defer = true;
				// Append to document.
				const firstScript = document.getElementsByTagName('script')[0];
				firstScript.parentNode.insertBefore(jsTag, firstScript);
			}
		}
		checkFancyboxReady() {
			if (typeof Fancybox != 'undefined') {
				this.fancyLoaded = true;
				this.initializeLightbox();
				return;
			}
			const checkInterval = setInterval(() => {
				this.initializeFancyboxScript();
				if (this.isStylesheetEnabled('enqueue_fancybox_css')) {
					this.loadNonCriticalCSS('css/fancybox.min.css');
				}
				if (typeof Fancybox != 'undefined') {
					clearInterval(checkInterval);
					this.fancyLoaded = true;
					this.initializeLightbox();
				}
			}, 700);
			setTimeout(() => {
				if (!this.fancyLoaded) {
					clearInterval(checkInterval);
				}
			}, 5000);
		}

		initializeLightbox() {
			if (typeof Fancybox == 'undefined') return;
			// Only the gallery's own anchors: Fancybox keeps one set of options per selector, so a
			// shared "[data-fancybox]" bind (e.g. another plugin's) would replace these options,
			// and other plugins' [data-fancybox] links would open with the gallery's.
			Fancybox.bind('[data-fancybox="view"]', {
				...lightboxL10n(),
				// General options
				backdropClick: "close",         // ['close'|'iterate'|false] Close on backdrop click.
				idle: false,                    // Keep the toolbar and arrows visible (Fancybox hides them after 3.5 s still).
				mainClass: "wcgs-fancybox-wrapper",
				// Animation options.
				animated: true,                 // [true|false] Enable/disable animations
				hideClass: "f-fadeOut",         // Hide animation class
				showClass: "f-fadeIn",          // Show animation class
				animationDuration: 1000,         // Animation duration in ms
				// Toolbar options.
				Toolbar: {
					display: {
						left: this.settings.l_img_counter == '1' ? ["infobar"] : '',
						middle: [],
						right: this.getLightboxButtons(),
					}
				},
				Thumbs: false,
				// Carousel options
				Carousel: {
					Panzoom: {
						decelFriction: 0.5,
					},
					// Fancybox has no "no animation" transition: an unknown name never ends, so the previous
					// slide stays stacked under the new one. Jump to the page instead (friction 0 = instant).
					...('no_animation' === this.settings.lightbox_sliding_effect
						? { transition: false, friction: 0 }
						: { transition: this.settings.lightbox_sliding_effect }), // ['slide'|'crossfade'|'classic']
					transitionDuration: 1000,    // Transition duration in ms
				},
				// Image options
				Image: {
					zoom: true,                 // [true|false] Enable image zoom
					preload: 3,                 // Number of images to preload
					click: "toggleZoom",        // ['close'|'toggleZoom'|'next'|false]
					wheel: "zoom",              // ['zoom'|'slide'|'close'|false]
					imageProtection: true,      // [true|false] Disable right-click
				},
				Video: {
					autoplay: true,             // [true|false] Autoplay videos
					loop: true,                 // [true|false] Loop videos
					mute: true,                 // [true|false] Mute videos
					ratio: 16 / 9,              // Video aspect ratio
				},
				// Other options
				caption: (fancybox, slide) => {
					if (this.settings.lightbox_caption == '1') {
						// Fancybox renders the caption as HTML, and the browser has
						// already decoded data-caption: show it as text.
						return this.escapeHtml(slide.caption || '');
					}
					return '';
				},
				dragToClose: true, // [true|false] Enable drag-to-close
				// Events
				on: {
					reveal: (fancybox, slide) => {
						if (slide && /^(youtube|vimeo|iframe|html5video|video)$/.test(slide.type || '')) {
							announceVideoPlay();
						}
						// Elementor's own lightbox would open over this one.
						qsa(".wcgs-fancybox-wrapper ~ .elementor-lightbox").forEach((element) => element.remove());
					}
				}
			});

		}
		getLightboxButtons() {
			const buttons = [];
			if (this.settings.gallery_fs_btn === "1") buttons.push("fullscreen");
			buttons.push("close");
			return buttons;
		}
		initializeXzoomJSScript() {
			const xzoomJsScriptId = 'wcgs-xzoom-js';
			// Check if zoom.js script is already added.
			if (!document.getElementById(xzoomJsScriptId)) {
				// zoom.js JavaScript.
				const jsTag = document.createElement('script');
				jsTag.src = this.publicUrl + 'js/zoom.min.js';
				jsTag.id = xzoomJsScriptId;
				jsTag.defer = true;
				// Append to document
				const firstScript = document.getElementsByTagName('script')[0];
				firstScript.parentNode.insertBefore(jsTag, firstScript);

			}
		}
		// Grayscale.
		addGrayscale() {
			if (this.settings.grayscale && this.settings.grayscale !== 'gray_off') {
				let grayClass = this.settings.grayscale;
				addClass(qsa('.wcgs-slider-image img'), '' + grayClass + '');
			}
		}
		checkZoomAPIReady() {
			setTimeout(() => {
				const checkInterval = setInterval(() => {
					this.initializeXzoomJSScript();
					if (typeof window.wcgs_xzoom == 'function') {
						clearInterval(checkInterval);
						this.zoomLoaded = true;
						this.initializeZoom();
					}
				}, 300);
				setTimeout(() => {
					if (!this.zoomLoaded) {
						clearInterval(checkInterval);
					}
				}, 5000);
			}, 100);

		}

		initializeZoom() {
			this.setupZoomEffect();
		}
		// The inside zoom: 1.5x for 'in_side', 2x for 'zoom_2x' (the zoom levels of 3.2.1).
		setupZoomEffect() {
			const level = 'zoom_2x' === this.settings.zoom_type ? 2 : 1.5;
			qsa('.wcgs_xzoom').forEach((image) => {
				if (!image.wcgsZoomLevel) {
					image.wcgsZoomLevel = true;
					const full = new Image();
					full.src = image.getAttribute('xoriginal') || '';
					// Bound before xZoom's own mouseenter (which opens the zoom), so it runs first.
					on(image, 'mouseenter.wcgsZoomLevel', null, () => {
						const zoom = image.wcgs_xzoom;
						if (zoom && zoom.options) {
							zoom.options.defaultScale = zoomScale(full.naturalWidth, widthOf(image), level);
						}
					});
				}
				window.wcgs_xzoom(image, {
					position: 'inside',
					defaultScale: 0,
					lensCollision: true,
					smoothZoomMove: 12,
					rootOutput: false,
				});
			});
		}

		areAllAttributesEmpty(variation) {
			for (let key in variation) {
				if (variation[key] && variation[key].trim() !== '') {
					return false; // If any attribute has a value, return false
				}
			}
			return true; // All attributes are empty
		}
		// The chosen attributes. With `rendered`, the ones the page was rendered
		// with: the options and radios marked selected in the markup (URL
		// attributes or the product's default ones), whatever the fields hold now.
		// variations_table: the .variations element (or null).
		collectVariationData(variations_table, rendered = false) {
			let variationsArray = {};
			findAll(variations_table, 'tr, .aux-dropdown').forEach((element) => {
				const select = findAll(element, 'select');
				let attributeName = dataOf(select[0], 'attribute_name');
				let attributeValue = rendered ? optionValue(findAll(select, 'option').filter((option) => option.defaultSelected)[0]) || '' : (select[0] ? selectValue(select[0]) : undefined);
				if (findAll(element, 'input[type=radio]').length > 0) {
					// If radio buttons are used.
					// Get the name and value of the selected radio button.
					const radio = rendered ? findAll(element, 'input[type=radio]').filter((input) => input.defaultChecked)[0] : findAll(element, 'input[type=radio]:checked')[0];
					attributeName = attrOf(radio, 'name');
					attributeValue = radio ? radio.value.replace(/\r/g, '') : undefined;
				}

				// Only add to variationsArray if attributeName is not already present.
				if (attributeName && !(attributeName in variationsArray)) {
					variationsArray[attributeName] = attributeValue;
				}
			});
			if (this.areAllAttributesEmpty(variationsArray)) {
				return {};
			}
			return variationsArray;
		}

		initializeThumbnailSlider() {
			if (this.state.isHideThumbLayout) {
				return;
			}
			// Check if there are thumbnail items.
			const thumbnailItems = qsa('.gallery-navigation-carousel:not(.spswiper-initialized) .wcgs-thumb', this.gallery).length;
			if (thumbnailItems == 0) return;
			const swipeContainer = qsa('.gallery-navigation-carousel.spswiper', this.gallery);
			// Get gallery layout and settings.
			const galleryLayout = (this.settings.gallery_layout == 'vertical' ||
				this.settings.gallery_layout == 'vertical_right') ? 'vertical' : 'horizontal';

			// Vertical thumbnails size themselves; horizontal ones show the set number.
			let thumbnailsItemToShow = parseInt(this.settings.thumbnails_item_to_show);
			var thumbnails_sliders_space = this.settings.thumbnails_sliders_space && typeof this.settings.thumbnails_sliders_space.width != 'undefined' ? this.settings.thumbnails_sliders_space.width : 6;
			if (galleryLayout == 'vertical') {
				thumbnailsItemToShow = 'auto';
			}
			// Initialize thumbnail spswiper.
			this.spswiper.thumb = new SPSwiper(swipeContainer[0], {
				slidesPerView: thumbnailsItemToShow,
				direction: galleryLayout,
				autoplay: this.getThumbAutoplaySettings(),
				speed: parseInt(this.settings.autoplay_speed),
				watchSlidesVisibility: true,
				watchSlidesProgress: true,
				autoHeight: false,
				watchOverflow: true,
				loop: this.settings.infinite_loop == '1',
				spaceBetween: parseInt(thumbnails_sliders_space),
				freeMode: this.settings.free_mode == '1',
				mousewheel: this.settings.mouse_wheel == '1',
				simulateTouch: true,
				a11y: this.getAccessibilitySettings(),
				on: {
					init: () => {
						setTimeout(() => {
							removeClass(this.gallery, 'wcgs-spswiper-before-init');
						}, 400);
					},
				}
			});
			// Check and update arrow visibility.
			this.checkArrowsVisibility();

			// Setup the thumbnail line of the top line style.
			if (this.settings.thumbnail_style == 'top_line') {
				this.setupThumbnailBottomLine();
			}

		}

		getThumbAutoplaySettings() {
			if (this.settings.autoplay != '1') return false;
			return {
				delay: parseInt(this.settings.autoplay_interval) || 3000,
				pauseOnMouseEnter: false
			};
		}

		getAccessibilitySettings() {
			if (this.settings.accessibility != '1') return false;
			return {
				prevSlideMessage: wcgsI18n('prev_slide', 'Previous slide'),
				nextSlideMessage: wcgsI18n('next_slide', 'Next slide')
			};
		}

		checkArrowsVisibility() {
			if (this.spswiper.thumb) {
				const allowSlidePrev = this.spswiper.thumb.allowSlidePrev;
				const allowSlideNext = this.spswiper.thumb.allowSlideNext;
				const arrows = qsa(".gallery-navigation-carousel-wrapper .wcgs-spswiper-arrow", this.gallery);
				if (allowSlidePrev || allowSlideNext) {
					show(arrows);
				} else {
					hide(arrows);
				}
			}
		}

		setupThumbnailBottomLine() {
			if (this.settings.gallery_layout == 'hide_thumb') {
				return;
			}
			setTimeout(() => {
				this.spswiper.thumb.on('sliderMove', () => {
					this.setThumbnailBorderPosition();
				});
				this.spswiper.gallery.on('slideChange', () => {
					setTimeout(() => {
						this.setThumbnailBorderPosition();
					}, 50);
				});
			}, 100);
			// Set initial line dimensions.
			setTimeout(() => {
				this.setThumbnailBorderPosition();

			}, 1000);
		}
		// Place the top line style's line on the active thumbnail.
		setThumbnailBorderPosition() {
			const isVertical = this.settings.gallery_layout == 'vertical' || this.settings.gallery_layout == 'vertical_right';
			const activeThumb = qs('.gallery-navigation-carousel-wrapper .wcgs-thumb.spswiper-slide-thumb-active', this.gallery);
			const activeThumbHeight = heightOf(activeThumb);
			const activeThumbPosition = positionOf(activeThumb);

			const activeThumbHeightTop = activeThumbPosition.top !== undefined ? 10 + activeThumbHeight + activeThumbPosition.top : 'auto';
			const activePosition = isVertical
				? (activeThumbPosition && activeThumbPosition.top !== undefined ? activeThumbPosition.top
					: -162) + this.spswiper.thumb.translate
				: (activeThumbPosition && activeThumbPosition.left !== undefined ? activeThumbPosition.left
					: -162) + this.spswiper.thumb.translate;
			const dimension = isVertical ? heightOf(activeThumb) : widthOf(activeThumb);

			const border = qsa('.gallery-navigation-carousel-wrapper .wcgs-border-bottom', this.gallery);
			css(border,
				isVertical
					? { height: dimension, top: activePosition }
					: this.settings.gallery_layout === 'horizontal_top'
						? { width: dimension, left: activePosition, bottom: 0, top: 'auto' }
						: { width: dimension, left: activePosition, bottom: activeThumbHeightTop, top: 'auto' }
			);
		}
		isMatch(variation_attributes, attributes) {
			let match = true;
			for (let attr_name in variation_attributes) {
				if (variation_attributes.hasOwnProperty(attr_name)) {
					let val1 = variation_attributes[attr_name];
					let val2 = attributes[attr_name];
					if (val1 !== undefined && val2 !== undefined && val1.length !== 0 && val2.length !== 0 && val1 !== val2) {
						match = false;
					}
				}
			}
			return match;
		};
		findMatchingVariations(variations, attributes) {
			let matching = [];
			for (let i = 0; i < variations.length; i++) {
				let variation = variations[i];
				if (isEmptyObject(attributes)) {
					if (isEmptyObject(variation[0])) {
						const response = variation[1];
						if (response.length > 0) {
							mergeInto(matching, response);
							return matching;
						}
					}
				} else if (this.isMatch(variation[0], attributes) && !isEmptyObject(variation[0])) {
					mergeInto(matching, variation[1]);
				}
			}
			return matching;
		};

		// The variation galleries come with the page (wcgs_object.wcgs_data); without them
		// the gallery stays as it is.
		// Returns whether the gallery is rebuilt.
		updateGalleryBasedOnVariations(variationsArray, data) {
			if (JSON.stringify(this.state.lastVariationActive) === JSON.stringify(variationsArray)) {
				return false; // No change in variations.
			}
			let rendered = false;
			if (data.length > 0) {
				// Skip null items (deleted attachments). PHP drops them already; this is a guard, as in Pro.
				let variationsItems = this.findMatchingVariations(data, variationsArray).filter((item) => item && 'object' === typeof item);
				if (variationsItems.length > 0) {
					this.renderGallery(variationsItems);
					rendered = true;
				}
			}
			this.state.lastVariationActive = variationsArray;
			return rendered;
		}
		// On a reload the browser puts the shopper's last choice back into the
		// variation fields, with no change event, so the page can show the gallery
		// of another variation (or the product's) than the one chosen. Start from
		// the variation the page was rendered for and switch to the chosen one.
		// Returns whether the gallery is rebuilt.
		showRestoredVariation() {
			// The fields of this gallery's product (a page can hold other variation
			// forms, e.g. in a shortcode page or a sticky add-to-cart bar).
			let variations_table = findAll(this.gallery ? this.gallery.closest('.product') : null, '.variations:not(.spswp-shop-variations)')[0] || null;
			if (!variations_table) {
				variations_table = qs('.variations:not(.spswp-shop-variations)');
			}
			if (!variations_table) {
				return false;
			}
			this.state.lastVariationActive = this.collectVariationData(variations_table, true);
			return this.updateGalleryBasedOnVariations(this.collectVariationData(variations_table), wcgs_object.wcgs_data || []);
		}
		// Video come last.
		sortByVideoLast(array) {
			return array.sort((a, b) => {
				if (a.video && !b.video) return 1;  // `a` with video comes last
				if (!a.video && b.video) return -1; // `b` with video comes last
				return 0;                           // Maintain order if both or neither have `video`
			});
		}
		// How the videos are shown, as WCGS_Public_Helper::video_presentation():
		// 'none' (video gallery off) or 'in_gallery'.
		getVideoPresentation() {
			const enabled = this.settings.video_gallery;
			if (undefined !== enabled && null !== enabled && (!enabled || '0' === enabled)) {
				return 'none';
			}
			return 'in_gallery';
		}
		// Without the video gallery, the video images show as plain images.
		applyVideoPresentation(items) {
			if ('in_gallery' === this.state.videoPresentation) {
				return items;
			}
			return items.map((item) => {
				if (!item || !item.video) {
					return item;
				}
				const { video, ...image } = item;
				return image;
			});
		}

		renderGallery(variationsItems) {
			variationsItems = this.uniqueMultidimensionalArray(variationsItems, 'full_url');
			variationsItems = this.applyVideoPresentation(variationsItems);
			// Videos are ordered only when they sit in the gallery.
			if ('in_gallery' === this.state.videoPresentation && this.settings.video_order && this.settings.video_order == 'video_come_last') {
				variationsItems = this.sortByVideoLast([...variationsItems]);
			}
			// Batch DOM manipulations.
			const galleryContainer = this.gallery;
			const carouselWrapper = qsa('.wcgs-carousel .spswiper-wrapper', galleryContainer);
			const thumbnailWrapper = qsa('.gallery-navigation-carousel .spswiper-wrapper', galleryContainer);
			const spswiperPagination = qsa('.wcgs-carousel  .spswiper-pagination', galleryContainer);
			// .empty().append( fragment ): the fragment goes into the last element, copies into the others.
			const replaceContent = (elements, fragment) => {
				elements.forEach((element) => element.replaceChildren());
				insertInto(fragment, elements, false);
			};
			// Use document fragment for faster rendering
			const galleryFragment = document.createDocumentFragment();
			const thumbnailFragment = document.createDocumentFragment();

			variationsItems.forEach((item, index) => {
				if (!item) return;

				const galleryItemHTML = this.generateGalleryItemHTML(item, index);
				// Append to document fragments instead of direct DOM.
				galleryFragment.appendChild(parseHTML(galleryItemHTML));
				if (!this.state.isHideThumbLayout) {
					thumbnailFragment.appendChild(parseHTML(this.generateThumbnailItemHTML(item, index)));
				}
			});
			// Append all items to the DOM.
			setTimeout(() => {
				const preloaders = qsa('.wcgs-gallery-preloader', this.gallery);
				css(preloaders, 'z-index', 999);
				css(preloaders, 'opacity', 1);
				hide(qsa('.gallery-navigation-carousel-wrapper .wcgs-border-bottom', this.gallery));
				addClass(this.gallery, 'wcgs-transition-none');
				if (this.spswiper.gallery) {
					this.spswiper.gallery.destroy(true, true);
				}
				if (this.spswiper.thumb) {
					this.spswiper.thumb.destroy(true, true);
				}
				// Reset spswiper references.
				this.spswiper = {
					thumb: null,
					gallery: null
				};
				// Single DOM insertion.
				spswiperPagination.forEach((element) => element.replaceChildren());
				replaceContent(carouselWrapper, galleryFragment);
				replaceContent(thumbnailWrapper, thumbnailFragment);
				this.players = new Map();
				this.initializeGallery();
				setTimeout(() => {
					const preloader = qsa('.wcgs-gallery-preloader');
					animate(preloader, {
						opacity: 0
					}, 300, () => {
						css(preloader, 'z-index', -99);
					});
					removeClass(this.gallery, 'wcgs-transition-none');
					show(qsa('.gallery-navigation-carousel-wrapper .wcgs-border-bottom'));
					if (this.settings.show_caption == '1') {
						qsa('.wcgs-carousel .wcgs-slider-image', this.gallery).forEach(function (sliderImage) {
							let img_cap = dataOf(qs('img', sliderImage), 'cap');
							if (img_cap && !qsa('.wcgs-slider-image-caption', sliderImage).length) {
								const caption = parseHTML('<div class="wcgs-slider-image-caption"><span></span></div>');
								sliderImage.appendChild(caption);
								setText(qsa('span', caption), img_cap);
							}
						});
					}
				}, 150);
			}, 200);
		}
		// Add a method to generate thumbnail HTML
		generateThumbnailItemHTML(item, index) {
			if (!item) return;
			let lazyAttr = this.lazyAttr;
			if (index < 2) {
				lazyAttr = '';
			}
			const altText = this.escapeAttribute(item.alt_text || '');
			const caption = this.escapeAttribute(item.cap || '');
			const videoType = item.hasOwnProperty('video') ? this.getVideoType(item.video) : null;
			return `<div class="wcgs-thumb spswiper-slide">
            <img alt="${altText}" data-cap="${caption}" src="${this.escapeAttribute(item.thumb_url)}" ${videoType ? `data-type="${videoType}"` : ''} ${lazyAttr}
            /> </div>`;
		}
		// Add this method to handle preloader removal.
		removePreloader() {
			if (this.state.isPreloader) {
				const preloader = qsa('.wcgs-gallery-preloader');
				if (preloader.length) {
					// Hold the preloader until the slider is laid out (it drops
					// wcgs-spswiper-before-init), so the preload style lasts as
					// long as the loading does. Give up after 10 s.
					const startedAt = Date.now();
					const checkInterval = setInterval(() => {
						if (hasClass(this.gallery, 'wcgs-spswiper-before-init') && Date.now() - startedAt < 10000) {
							return;
						}
						clearInterval(checkInterval);
						animate(preloader, {
							opacity: 0
						}, 300, () => {
							css(preloader, 'z-index', -99);
						});
						css(qsa('#wpgs-gallery.wcgs-woocommerce-product-gallery .wcgs-carousel, #wpgs-gallery.wcgs-woocommerce-product-gallery .gallery-navigation-carousel-wrapper'), 'visibility', 'visible');
					}, 100);
				}
			}
		}
		initializeMainSlider() {
			const mainSliderSelector = '.wcgs-carousel.spswiper';
			const mainSliderContainer = qsa(mainSliderSelector, this.gallery);
			const mainSliderSlides = findAll(mainSliderContainer, '.spswiper-slide');
			// Check if main slider container and slides exist.
			if (mainSliderContainer.length == 0 || mainSliderSlides.length == 0) {
				console.log('Main slider container or slides not found');
				return;
			}
			try {
				let adaptive_height = (this.settings.slider_height_type && this.settings.slider_height_type == 'adaptive') ? true : false;
				adaptive_height = this.settings.slide_orientation == 'vertical' ? true : adaptive_height;
				// Add navigation/pagination only when enabled. Passing undefined
				// would wipe Swiper's module defaults and crash the slider.
				const sliderConfig = {
					slidesPerView: this.state.slidesPerView,
					spaceBetween: this.state.slideSpaceBetween,
					lazyPreloadPrevNext: 0,
					autoHeight: adaptive_height,
					speed: parseInt(this.settings.autoplay_speed),
					direction: this.settings.slide_orientation,
					effect: this.settings.fade_slide,
					loop: this.settings.infinite_loop == '1',
					autoplay: this.getThumbAutoplaySettings(),
					mousewheel: this.settings.mouse_wheel == '1',
					thumbs: !this.state.isHideThumbLayout ? {
						spswiper: this.spswiper.thumb
					} : null,
					on: {
						init: () => this.handleMainSliderInit(),
						slideChange: () => this.handleMainSliderChange(),
						transitionEnd: () => this.sweepOrphanedZoomOverlays(),
						// loopFix's slideTo runs with runCallbacks=false, so only
						// this event covers its DOM moves.
						loopFix: () => this.sweepOrphanedZoomOverlays(),
					}
				};
				const sliderNavigation = this.getMainSliderNavigationSettings();
				if (sliderNavigation) {
					sliderConfig.navigation = sliderNavigation;
				}
				const sliderPagination = this.getMainSliderPaginationSettings();
				if (sliderPagination) {
					sliderConfig.pagination = sliderPagination;
				}
				// Initialize the main slider using SPSwiper.
				this.spswiper.gallery = new SPSwiper(mainSliderContainer[0], sliderConfig);
			} catch (error) {
				console.log('Error initializing main slider:', error);
			}
		}
		getMainSliderNavigationSettings() {
			// Undefined when disabled; the caller must omit the key entirely.
			if (!this.settings.navigation && !this.settings.thumbnailnavigation) return;
			return this.settings.navigation == '1' ? ({
				nextEl: ".wcgs-carousel .wcgs-spswiper-button-next",
				prevEl: ".wcgs-carousel .wcgs-spswiper-button-prev",
			}) : (this.settings.thumbnailnavigation == '1') ? ({
				nextEl: ".gallery-navigation-carousel .wcgs-spswiper-button-next",
				prevEl: ".gallery-navigation-carousel .wcgs-spswiper-button-prev",
			}) : undefined;
		}
		// Native mouseenter/mouseleave: the hover-only pagination and arrows also
		// hide when the pointer leaves the gallery from an open zoom overlay
		// (xZoom's close dispatches a native mouseleave).
		navigationArrowsVisibility() {
			var pagination_visibility = (this.settings.pagination_visibility == 'hover') ? true : false;
			if (pagination_visibility) {
				hide(qsa(".wcgs-carousel .spswiper-pagination", this.gallery));
				const carousel = qsa(".wcgs-carousel", this.gallery);
				on(carousel, 'mouseenter', null, () => {
					show(qsa(".wcgs-carousel .spswiper-pagination", this.gallery));
					this.refreshDynamicBullets();
				});
				on(carousel, 'mouseleave', null, () => {
					hide(qsa(".wcgs-carousel .spswiper-pagination", this.gallery));
				});
			}
			const navigation_visibility = (this.settings.navigation_visibility == 'hover') ? true : false;
			if (navigation_visibility && qsa('.wcgs-carousel .spswiper-slide', this.gallery).length > 1) {
				hide(qsa(".wcgs-carousel .wcgs-spswiper-arrow", this.gallery));
				const carousel = qsa(".wcgs-carousel", this.gallery);
				on(carousel, 'mouseenter', null, () => {
					show(qsa(".wcgs-carousel .wcgs-spswiper-arrow", this.gallery));
				});
				on(carousel, 'mouseleave', null, () => {
					hide(qsa(".wcgs-carousel .wcgs-spswiper-arrow", this.gallery));
				});
			}
		}


		/**
		 * Re-measure dynamic bullets once the pagination is shown. Swiper sizes
		 * them from their rendered width, which is 0 while the hover-only
		 * pagination is hidden, and that leaves a single cut-off bullet.
		 *
		 * @since 4.0.0
		 */
		refreshDynamicBullets() {
			const gallery = this.spswiper.gallery;
			if (gallery && !gallery.destroyed && gallery.pagination && gallery.params.pagination && gallery.params.pagination.dynamicBullets) {
				gallery.pagination.update();
			}
		}

		getMainSliderPaginationSettings() {
			// Undefined when disabled; the caller must omit the key entirely.
			if (this.settings.pagination != '1') return;
			// Bullets, dynamic bullets or strokes (bullets styled as bars).
			const dynamicBullets = this.settings.pagination_type === 'dynamic';

			return {
				el: '.wcgs-carousel .spswiper-pagination',
				type: 'bullets',
				clickable: true,
				dynamicBullets: dynamicBullets,
				renderBullet: function (index, className) {
					return '<span class="' + className + '"><span class="number">' + (index + 1) + '</span></span>';
				},
			};
		}
		/**
		 * Remove zoom overlays orphaned on non-active slides. loopFix can move
		 * a slide mid-hover, swallowing the mouseleave that closes its zoom
		 * overlay, so the stale preview reappears as a veil over the image.
		 */
		sweepOrphanedZoomOverlays() {
			if (this.settings.zoom != '1') return;
			const orphanSelector = '.wcgs_xzoom-source, .wcgs_xzoom-preview, .zoom-tint, [class*="xzoom-caption"]';
			qsa('.wcgs-carousel .spswiper-slide', this.gallery).forEach((slide) => {
				if (hasClass(slide, 'spswiper-slide-active')) return;
				const orphans = qsa(orphanSelector, slide);
				if (!orphans.length) return;
				// Prefer instance cleanup so the zoom closure state stays consistent.
				const zoomImage = qs('img.wcgs_xzoom', slide);
				const zoomInstance = zoomImage ? zoomImage.wcgs_xzoom : undefined;
				if (zoomInstance && typeof zoomInstance.closezoom === 'function') {
					zoomInstance.closezoom();
				}
				// Hard-remove anything still attached (also covers leftovers
				// without a reachable instance). Idempotent by construction.
				qsa(orphanSelector, slide).forEach((element) => element.remove());
			});
		}
		/**
		 * Clear any live text selection — dblclicks on the nav arrows can
		 * extend it across slides, painting a translucent veil over the images.
		 */
		clearGallerySelection() {
			if (window.getSelection && !window.getSelection().isCollapsed) {
				window.getSelection().removeAllRanges();
			}
		}
		handleMainSliderInit() {
			// Additional logic after the main slider is initialized, if necessary.
			if (this.settings.navigation) {
				// Debounced navigation handler.
				const debouncedNavigation = debounce((e) => {
					// Prevent multiple rapid clicks.
					if (this.navigationLock) return;

					this.navigationLock = true;

					this.clearGallerySelection();

					// Determine navigation direction.
					const isNext = hasClass(e.currentTarget, 'wcgs-spswiper-button-next');

					try {
						if (this.spswiper.gallery) {
							if (isNext) {
								this.spswiper.gallery.slideNext();
							} else {
								this.spswiper.gallery.slidePrev();
							}
						}
					} catch (error) {
						console.log('Navigation error:', error);
					} finally {
						// Reset lock after a short delay.
						setTimeout(() => {
							this.navigationLock = false;
						}, 300);
					}
				}, 10);
				// Remove existing handlers and attach new ones
				const navigationArrows = qsa('.gallery-navigation-carousel .wcgs-spswiper-button-next, .gallery-navigation-carousel .wcgs-spswiper-button-prev', this.gallery);
				off(navigationArrows, 'click.wcgsNavigation');
				on(navigationArrows, 'click.wcgsNavigation', null, (e) => {
					e.preventDefault();
					e.stopPropagation();
					debouncedNavigation(e);
				});
			}
			setTimeout(() => {
				removeClass(this.gallery, 'wcgs-spswiper-before-init');
			}, 400);
		}
		handleMainSliderChange() {
			// Run both cleanups synchronously at event time, before the
			// deferred work below.
			this.sweepOrphanedZoomOverlays();
			this.clearGallerySelection();
			// Stop the video of the slide left behind.
			setTimeout(() => {
				if (this.spswiper.gallery && Number.isInteger(this.spswiper.gallery.activeIndex)) {
					const currentSlide = this.spswiper.gallery.activeIndex;
					const previousIndex = this.spswiper.gallery.previousIndex ? this.spswiper.gallery.previousIndex : currentSlide - 1;
					// .eq(): a set of none or one slide; -1 is the last one.
					const previousSlideElement = eqOf(qsa('.wcgs-carousel .spswiper-slide', this.gallery), previousIndex);
					const previousSlideSet = previousSlideElement ? [previousSlideElement] : [];
					// Stop videos on previous slide.
					this.stopVideosOnPreviousSlide(previousSlideSet);
					// Stop previous slide bunny video.
					this.stopBunnyVideo(previousSlideSet);
				}
			}, 500);
		}

		// Stop bunny video on previous slide.
		stopBunnyVideo(slide) {
			const iframe = findAll(slide, 'iframe.wcgs-bunny-iframe')[0];
			if (!iframe) return;

			// Save original src if not already stored
			if (!iframe.dataset.originalSrc) {
				iframe.dataset.originalSrc = iframe.src;
			}

			// Reset src to original with autoplay=false
			const url = new URL(iframe.dataset.originalSrc);
			url.searchParams.set('autoplay', 'false'); // ensure autoplay off
			url.searchParams.set('mute', 'true');      // keep muted if needed
			iframe.src = url.toString();
		}

		uniqueMultidimensionalArray(arr, key) {
			let uniqueArray = [];
			let uniqueKeys = [];
			eachOf(arr, function (index, item) {
				// Check if the key value is not already in the uniqueKeys array. Skip null
				// items (deleted attachments), which would make `key in item` throw.
				if (item && 'object' === typeof item && key in item && uniqueKeys.indexOf(item[key]) === -1) {
					uniqueKeys.push(item[key]); // Add the key value to the uniqueKeys array.
					uniqueArray.push(item); // Add the entire item to the uniqueArray.
				}
			});
			return uniqueArray;
		}
		generateGalleryItemHTML(item, index) {
			let lazyAttr = this.lazyAttr;
			if (index < 2) {
				lazyAttr = '';
			}
			// Attribute values: a quote in a caption would break the markup.
			const caption = this.escapeAttribute(item.cap || '');
			const altText = this.escapeAttribute(item.alt_text || '');
			const imageUrl = this.escapeAttribute(item.url);
			const fullUrl = this.escapeAttribute(item.full_url);
			const videoCheck = item.hasOwnProperty('video') ? true : false;
			const lightbox_thumb = 'data-thumb="' + this.escapeAttribute(item.thumb_url) + '"';
			let videoHTML = '';
			let lightboxHTML = '';
			// The lightbox anchor opens the image, or a video card's video.
			let lightboxHref = fullUrl,
				lightboxType = '';
			let video_icon_type = '',
				dataVideoId = '',
				zoomData = `xoriginal="${fullUrl}"`,
				style = '',
				cardClass = '',
				cardAttributes = '';
			if (videoCheck) {
				let videoType = this.getVideoType(item.video);
				const video_data = this.generateVideoHTML(item, videoType);
				video_icon_type = `data-type="${videoType}"`
				dataVideoId = 'data-videoid="' + this.escapeAttribute(video_data[1]) + '"';
				cardClass = ' video';
				const popup = this.getVideoPopupData(item.video);
				lightboxHref = this.escapeAttribute(popup.src);
				lightboxType = popup.type ? ` data-type="${popup.type}"` : '';
				if (!this.state.videoOnlyPopup) {
					videoHTML = video_data[0];
					style = ' style="visibility: hidden;"';
					videoHTML = `<div class="wcgs-iframe-wrapper ${this.state.video_icon_position}">${videoHTML}<img ${style} class="skip-lazy wcgs-slider-image-tag wcgs-lazyloaded" ${video_icon_type} alt="${altText}" data-cap="${caption}" src="${imageUrl}" ${dataVideoId} data-image="${imageUrl}" height="${item.imageHeight}" width="${item.imageWidth}" ${lazyAttr} /></div>`;
				} else {
					// No zoom on a video card (as in 3.x); with the lightbox off, the play icon opens the video on its own.
					cardAttributes = ` data-video-popup="${lightboxHref}" data-video-type="${popup.type}"`;
					videoHTML = `<div class="wcgs-video-icon-wrapper ${this.state.video_icon_position}"></div><img ${style} class="skip-lazy wcgs-slider-image-tag wcgs-lazyloaded" ${video_icon_type} alt="${altText}" data-cap="${caption}" src="${imageUrl}" ${dataVideoId} height="${item.imageHeight}" width="${item.imageWidth}" data-image="${imageUrl}" ${lazyAttr} />`;
				}
			} else {
				videoHTML = `<img ${style} class="skip-lazy wcgs-slider-image-tag wcgs_xzoom wcgs-lazyloaded" ${video_icon_type} alt="${altText}" data-cap="${caption}" src="${imageUrl}" ${dataVideoId} data-image="${imageUrl}" ${zoomData} ${lazyAttr} height="${item.imageHeight}" width="${item.imageWidth}" />`;
			}
			// On a video card the lightbox icon, the image and the play icon all open the video.
			if (this.settings.lightbox == '1') {
				lightboxHTML = `<a class="wcgs-slider-lightbox" data-caption="${caption}" aria-label="${escAttr(wcgsI18n('lightbox', 'Open lightbox'))}" href="${lightboxHref}" ${lightbox_thumb}${lightboxType} data-fancybox="view"><div class="wcgs-lightbox grid-lightbox ${this.state.iconPosition}"><span class="sp-wgsp-icon-${this.state.lightboxIcon}"></span></div></a>`;
			}
			return `<div class="spswiper-slide"><div class="wcgs-slider-image${cardClass}"${cardAttributes}>${lightboxHTML} ${videoHTML}</div></div>`;
		}
		// The popup of a video card: get_video_embed_link() and
		// get_video_popup_type() of product-images.php.
		getVideoPopupData(url) {
			const videoUrl = String(url || '');
			switch (this.getVideoType(videoUrl)) {
				case 'youtube':
					return { src: `https://www.youtube.com/embed/${this.extractYouTubeId(videoUrl)}`, type: '' };
				case 'dailymotion':
					return { src: this.generateDailymotionEmbedURL(videoUrl, ''), type: 'iframe' };
				case 'mediadelivery':
					return { src: videoUrl.replace('/play/', '/embed/'), type: 'iframe' };
				case 'facebook':
				case 'wistia':
				case 'sproutvideo':
					return { src: videoUrl, type: 'iframe' };
				default:
					return { src: videoUrl, type: '' };
			}
		}
		// Like esc_attr(): entities already in the value (get_the_title() gives
		// `&#8217;`, saved captions `&amp;`) are kept, not encoded twice.
		escapeAttribute(value) {
			return String(value ?? '').replace(/&(?!(?:#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);)/gi, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#039;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
		}
		// For text that is already decoded (a data-* attribute read by the
		// browser): every `&` is encoded, so `&lt;` shows as text, not a tag.
		escapeHtml(value) {
			return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
		}
		// With the lightbox off, the play icon of a popup video card opens its
		// video on its own. With it on, the card's lightbox anchor opens the video.
		openVideoPopup(card) {
			const src = card ? card.getAttribute('data-video-popup') : '';
			if (!src || typeof Fancybox == 'undefined') {
				return;
			}
			const item = { src, thumbSrc: attrOf(findAll(card, '.wcgs-slider-image-tag')[0], 'src') || '' };
			if (card.getAttribute('data-video-type')) {
				item.type = card.getAttribute('data-video-type');
			}
			Fancybox.show([item], {
				...lightboxL10n(),
				mainClass: 'wcgs-fancybox-wrapper wcgs-video-popup',
				backdropClick: 'close',
				dragToClose: true,
				Toolbar: {
					display: {
						left: [],
						middle: [],
						right: ['close'],
					}
				},
				Thumbs: false,
				Html: {
					videoAutoplay: true,
				},
				on: {
					reveal: () => announceVideoPlay(),
				},
			});
		}
		// Returns `fallback` when no video ID is found: the URL itself for the
		// inline iframe, '' for the popup link (PHP returns false there).
		generateDailymotionEmbedURL(url, fallback = url) {
			// Use regex to extract the video ID from the URL
			const matches = url.match(/(?:dailymotion\.com\/video\/|player\.html\?video=|embed\/video\/)([a-zA-Z0-9]+)/);
			if (matches) {
				const videoId = matches[1];
				return 'https://www.dailymotion.com/embed/video/' + videoId;
			}

			return fallback;
		}
		// The URL is sanitized on save (esc_url_raw); it is escaped here too, so
		// the markup never depends on that.
		generateVideoHTML(item, videoType) {
			let videoHTML = '';
			let videoId = '';
			const videoUrl = this.escapeAttribute(item.video);
			switch (videoType) {
				case 'youtube':
					videoId = this.extractYouTubeId(item.video);
					videoHTML = `<div class="wcgs-youtube-video skip-lazy wcgs-iframe" data-video-id="${this.escapeAttribute(videoId)}"></div><div class="wcgs-video-icon-wrapper ${this.state.video_icon_position}"></div>`;
					break;
				case 'vimeo':
					videoId = this.extractVimeoId(item.video);
					if (videoId.includes('/')) {
						videoId = videoId.replace('/', '?h=');
					}
					videoHTML = `<iframe class="skip-lazy wcgs-iframe" title="${escAttr(videoTitle('Vimeo'))}" src="https://player.vimeo.com/video/${this.escapeAttribute(videoId)}" frameborder="0" allow="autoplay; fullscreen" allowfullscreen></iframe>`;
					break;
				case 'dailymotion':
					videoId = this.generateDailymotionEmbedURL(item.video);
					videoHTML = `<iframe class="skip-lazy wcgs-iframe" title="${escAttr(videoTitle('Dailymotion'))}" src="${this.escapeAttribute(videoId)}" frameborder="0" allow="autoplay; fullscreen" allowfullscreen></iframe>`;
					break;
				case 'facebook':
					videoId = item.video;
					videoHTML = `<iframe class="skip-lazy wcgs-iframe facebook-iframe" title="${escAttr(videoTitle('Facebook'))}" src="${videoUrl}" frameborder="0" allow="autoplay; fullscreen" allowfullscreen></iframe>`;
					break;
				case 'wistia':
					videoId = item.video;
					videoHTML = `<iframe class="skip-lazy wcgs-iframe wistia-iframe" title="${escAttr(videoTitle('Wistia'))}" src="${videoUrl}" frameborder="0" allow="autoplay; fullscreen" allowfullscreen></iframe>`;
					break;
				case 'sproutvideo':
					videoId = item.video;
					videoHTML = `<iframe class="skip-lazy wcgs-iframe sproutvideo-iframe" title="${escAttr(videoTitle('SproutVideo'))}" src="${videoUrl}" frameborder="0" allow="autoplay; fullscreen" allowfullscreen></iframe>`;
					break;
				case 'mediadelivery':
					videoId = item.video;
					videoHTML = `<iframe class="skip-lazy wcgs-iframe wcgs-bunny-iframe" title="${escAttr(videoTitle('Bunny Stream'))}" src="${videoUrl}" frameborder="0" allow="fullscreen" allowfullscreen></iframe>`;
					break;
				default:
					videoId = item.video;
					videoHTML = `<div class="wcgs-video-self-hosted"><video data-setup="{}" playsinline class="video-js" controls ><source src="${videoUrl}" type="video/mp4"></video></div>`;
					break;
			}
			return Array(videoHTML, videoId);
		}
		getVideoType(videoUrl) {
			if (videoUrl.includes('youtu')) return 'youtube';
			if (videoUrl.includes('vimeo')) return 'vimeo';
			if (videoUrl.includes('dailymotion')) return 'dailymotion';
			if (videoUrl.includes('facebook')) return 'facebook';
			if (videoUrl.includes('wistia')) return 'wistia';
			if (videoUrl.includes('sproutvideo')) return 'sproutvideo';
			if (videoUrl.includes('mediadelivery')) return 'mediadelivery';
			return 'html5video';
		}
		extractYouTubeId(videoUrl) {
			if (videoUrl.includes('shorts')) {
				const match = videoUrl.match(/\/shorts\/([a-zA-Z0-9_-]+)/);
				return match ? match[1] : '';
			} else {
				const match = videoUrl.match(/(?:youtu\.be\/|v=|\/v\/|embed\/|watch\?v=)([^#\&\?]{11})/);
				return match ? match[1] : '';
			}
		}
		extractVimeoId(videoUrl) {
			try {
				const url = new URL(videoUrl);
				return url.pathname.substring(1); // Remove the leading '/'
			} catch (error) {
				console.error("Invalid URL:", error);
				return null;
			}
		}

		bindEvents() {
			// Namespace all events and store handlers.
			this.eventHandlers.resize = this.handleResize.bind(this);
			this.eventHandlers.variation = this.handleVariationChange.bind(this);

			// Window events with namespaces.
			// Bridged: themes and plugins often run $(window).trigger('resize').
			off(window, 'resize.wcgsGallery');
			on(window, 'resize.wcgsGallery', null, this.eventHandlers.resize, true);
			// Another device whose values differ for a setting the script read at start: start again.
			wcgsDevices.watch(() => {
				if (!hasClass(document.body, 'elementor-editor-active') && wcgsDevices.needsRestart(this.device)) {
					window.location.reload();
				}
			});

			// Document events.
			// Bridged: WooCommerce's Clear link and swatch plugins fire the change
			// with jQuery's .trigger( 'change' ). (This .off() selector differs from the
			// .on() one, so it removes nothing, as before.)
			off(document, 'change.wcgsVariation', '.variations:not(.spswp-shop-variations) select');
			on(document, 'change.wcgsVariation', '.variations:not(.spswp-shop-variations) select, .variations:not(.spswp-shop-variations) input[type=radio]', this.eventHandlers.variation, true);

			// With the lightbox off, a popup video card's play icon opens its video.
			// With it on, setupVideoPopup() opens the lightbox at the video.
			off(document, 'click.wcgsVideoPopup');
			on(document, 'click.wcgsVideoPopup', '#wpgs-gallery .wcgs-slider-image.video[data-video-popup] .wcgs-video-icon-wrapper', (e) => {
				if (this.settings.lightbox == '1') {
					return;
				}
				e.preventDefault();
				this.openVideoPopup(e.currentTarget.closest('.wcgs-slider-image.video') || undefined);
			});

		}
		handleVariationChange(e) {
			// Debounce variation changes.
			if (this.variationTimeout) {
				clearTimeout(this.variationTimeout);
			}
			const variations_table = e.target && e.target.closest ? e.target.closest('.variations') : null;
			this.variationTimeout = setTimeout(() => {
				const variationData = wcgs_object.wcgs_data || [];
				const variationsArray = this.collectVariationData(variations_table);
				this.updateGalleryBasedOnVariations(variationsArray, variationData);
			}, 250);
		}
		handleResize() {
			let currentWidth = viewportWidth();
			if (!hasClass(document.body, "elementor-editor-active") && ((this.state.prevWindowWidth >= 768 && currentWidth < 768) || (this.state.prevWindowWidth < 768 && currentWidth >= 768))) {
				window.location.reload();
			}

			this.state.prevWindowWidth = currentWidth;
		}

		initializeVideoFeatures() {
			this.checkVideoJSAPIReady();
			// Setup video popup if enabled.
			if (this.settings.lightbox == '1') {
				this.setupVideoPopup();
			}
			// Add video icon on thumbnail.
			this.addVideoIcons();
		}

		addVideoIcons() {
			let video_icon_type = this.settings['video_icon'] !== undefined ? this.settings['video_icon'] : 'play-01';
			let video_icon_position = this.state.video_icon_position;
			let video_icon = `<i class="wcgs-video-icon sp-wgsp-icon-${video_icon_type}"></i>`;
			qsa('.wcgs-slider-image, .wcgs-thumb', this.gallery).forEach(function (element) {
				let slide = [element];
				const icon = dataOf(qs('img', element), 'type');
				let _this = qsa('.wcgs-video-icon-wrapper', element);
				if (hasClass(element, 'wcgs-thumb')) {
					_this = [element];
				}

				if (video_icon_type === 'native' && icon) {
					video_icon = icon == 'vimeo' ? '<i class="sp-wgsp-icon-vimeo wcgs-video-icon"></i>' : video_icon;
					video_icon = icon == 'facebook' ? '<i class="sp-wgsp-icon-facebook-circled wcgs-video-icon"></i>' : video_icon;
					video_icon = icon == 'youtube' ? '<i class="sp-wgsp-icon-youtube-play wcgs-video-icon "></i>' : video_icon;
					video_icon = icon == 'dailymotion' ? '<i class="sp-wgsp-icon-dailymotion wcgs-video-icon"></i>' : video_icon;
					video_icon = icon == 'html5video' ? '<i class="sp-wgsp-icon-play-01 wcgs-video-icon"></i>' : video_icon;
				}
				setTimeout(() => {
					if (findAll(slide, '.wcgs-video-self-hosted').length) {

						slide = findAll(slide, '.vjs-big-play-button');
						addClass(slide, video_icon_position);
						if (!findAll(slide, '.wcgs-video-icon').length) {
							insertHTML(slide, 'beforeend', video_icon);
						}
					}
				}, 1500);
				if (icon && !findAll(_this, '.wcgs-video-icon').length) {
					insertHTML(_this, 'beforeend', video_icon);
				}


			});
		}
		checkVideoJSAPIReady() {
			const selfHostedVideos = qsa('.wcgs-carousel .video-js', this.gallery);
			if (selfHostedVideos.length > 0) {
				const checkInterval = setInterval(() => {
					this.initializeVideoJSScript();
					if (this.isStylesheetEnabled('enqueue_video_css')) {
						this.loadNonCriticalCSS('css/video.min.css');
					}
					if (typeof videojs == 'function') {
						clearInterval(checkInterval);
						this.videoJsLoaded = true;
						this.initializeSelfHostedVideos();
					}
				}, 300);
				// Prevent infinite checking.
				setTimeout(() => {
					clearInterval(checkInterval);
					if (!this.videoJsLoaded) {
						console.log('Video.js script failed to load');
					}
				}, 5000);
			}
		}
		// Speed Optimization: whether the script loads a library's stylesheet ('enqueue_fancybox_css',
		// 'enqueue_video_css'; on unless saved off). The Swiper stylesheet is enqueued by PHP
		// (enqueue_swiper_css). The 'enqueue_*_js' toggles are not read: each library script is
		// injected only when its global (SPSwiper, Fancybox, videojs) does not exist yet, so a copy
		// another plugin or the theme loads is used instead.
		isStylesheetEnabled(key) {
			const value = this.settings[key];
			return undefined === value || null === value || !(false === value || '' === value || '0' === value || 0 === value);
		}
		loadNonCriticalCSS(file) {
			// Check if a <link> tag with the specific href exists
			const href = this.publicUrl + file;
			if (qsa(`link[rel="stylesheet"][href="${href}"]`).length === 0) {
				// If not, add the <link> tag dynamically
				const link = document.createElement('link');
				link.setAttribute('rel', 'stylesheet');
				link.setAttribute('href', href);
				insertInto(link, qsa('head'), false);
			}
		}
		initializeVideoJSScript() {
			const videoJsScriptId = 'wcgs-videojs-js';
			// Check if Video.js script is already added.
			if (!document.getElementById(videoJsScriptId)) {
				// Video.js JavaScript.
				const jsTag = document.createElement('script');
				jsTag.src = this.publicUrl + 'js/video.min.js';
				jsTag.id = videoJsScriptId;
				jsTag.defer = true;
				// Append to document.
				const firstScript = document.getElementsByTagName('script')[0];
				firstScript.parentNode.insertBefore(jsTag, firstScript);
			}
		}
		initializeSelfHostedVideos() {
			const selfHostedVideos = qsa('.wcgs-carousel .video-js', this.gallery);
			if (selfHostedVideos.length > 0 && typeof videojs != 'undefined') {
				selfHostedVideos.forEach((element) => {
					videojs(element);
				});
			}
		}

		setupVideoPopup() {
			const lightboxSelector = '.wcgs-carousel .wcgs-lightbox, .wcgs-slider-image .wcgs-video-icon, .wcgs-slider-image .wcgs-slider-image-tag, .wcgs_xzoom-source, .wcgs-slider-image.video';

			// Namespaced and unbound first: this runs again on every variation change.
			off(document, 'click.wcgsLightboxProxy');
			on(document, 'click.wcgsLightboxProxy', lightboxSelector, (e) => {
				e.preventDefault();
				if (parentsOf(e.target, '.wcgs-iframe-wrapper').length > 0) {
					return;
				}
				const activeSlideLink = qsa('.wcgs-carousel .spswiper-slide-active a');
				if (activeSlideLink.length) {
					document.querySelector(".wcgs-carousel .spswiper-slide-active a").click();
					const activeSlide = qsa('.wcgs-carousel .spswiper-slide-active');
					if (findAll(activeSlide, '.wcgs-youtube-video').length > 0) {
						this.pauseYouTubeVideo(activeSlide);
					} else {
						this.stopVideos(activeSlide);
					}
				}
			});
		}

		pauseYouTubeVideo(slide) {
			const videoElement = findAll(slide, '.wcgs-youtube-video');
			const videoId = dataOf(videoElement[0], 'video-id');
			const uniqueId = attrOf(videoElement[0], 'data-unique-id');
			const player = this.players.get(videoId + uniqueId);
			if (player && typeof player.pauseVideo == 'function') {
				player.pauseVideo();
			}
		}

		stopVideos(item) {
			const videos = findAll(item, 'video, iframe')[0];
			if (!videos) return;
			if (videos.tagName.toLowerCase() == 'video') {
				videos.pause();
			} else {
				const src = videos.src;
				videos.src = src; // Reset iframe source to stop video.
			}
		}
	}

	// Check if images are loaded (the former $.fn.wpgspimagesLoaded). As
	// before, it waits for none of them: it only preloads the first image, and
	// the promise's callbacks run on a later task, as jQuery 3's then() did.
	function wpgspimagesLoaded(containers) {
		const imgs = findAll(containers, 'img:not([src=""])');
		if (imgs.length) {
			const img = new Image();
			img.src = imgs[0].src;
		}
		return new Promise((resolve) => {
			setTimeout(resolve);
		});
	}
	// xZoom's defaultScale for a zoom level: at 0 it shows the full image at its own size (ratio
	// times the shown size), at 1 at the shown size; in between it scales linearly. The same as
	// zoomScale() of the live preview (Product/engine.js).
	function zoomScale(fullWidth, shownWidth, level) {
		if (!fullWidth || !shownWidth) {
			return 0;
		}
		const ratio = fullWidth / shownWidth;
		if (Math.abs(ratio - 1) < 0.01) {
			return 0;
		}
		return Math.max(-30, Math.min(1, (ratio - level) / (ratio - 1)));
	}
	// Utility Debounce Function.
	function debounce(func, wait = 10) {
		let timeout;
		return function executedFunction(...args) {
			const later = () => {
				clearTimeout(timeout);
				func(...args);
			};
			clearTimeout(timeout);
			timeout = setTimeout(later, wait);
		};
	}

	/**
	 * Whether the page is being loaded by a page-speed audit tool.
	 *
	 * Only the user agent is checked. Window-size guesses matched real
	 * desktop and mobile screens and left the gallery uninitialized there.
	 *
	 * @return {boolean} True for Lighthouse or GTmetrix.
	 */
	function is_pagespeed() {
		if (typeof navigator === 'undefined') {
			return false;
		}

		// Lighthouse (PageSpeed Insights) or GTmetrix in the user agent.
		if (/(lighthouse|gtmetrix)/i.test(navigator.userAgent || '')) {
			return true;
		}

		// Lighthouse in the client hints brands.
		const brands = navigator.userAgentData && navigator.userAgentData.brands;
		if (brands) {
			for (let i = 0; i < brands.length; i++) {
				if (brands[i] && brands[i].brand && brands[i].brand.toLowerCase() === 'lighthouse') {
					return true;
				}
			}
		}

		return false;
	}

	// Initialize gallery slider.
	function initGallerySlider() {
		addClass(qs('#wpgs-gallery'), 'wcgs-visible');
		new WooGallerySlider();
	}

	// Lazy-load: start the gallery when it scrolls into view. Page-speed
	// tools (and browsers without IntersectionObserver) start it right away
	// instead, so it is never left uninitialized. Any visible pixel counts:
	// a ratio threshold never fires on a gallery more than ~10 screens tall,
	// which then stayed on its spinners.
	if (wcgs_object.lazy_load_gallery == '1' && !is_pagespeed() && 'IntersectionObserver' in window) {
		const galleryEl = document.querySelector('.wcgs-woocommerce-product-gallery');
		if (galleryEl) {
			const viewportObserver = new IntersectionObserver(entries => {
				if (entries[0].isIntersecting) {
					viewportObserver.disconnect();
					initGallerySlider();
				}
			}, { threshold: 0 });
			viewportObserver.observe(galleryEl);
		}
	} else {
		onDomReady(initGallerySlider);
	}
})();

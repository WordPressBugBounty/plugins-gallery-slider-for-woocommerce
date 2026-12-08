(function () {
	'use strict';

	/**
	 * Run a function once the DOM is ready, always asynchronously (like
	 * jQuery's ready).
	 *
	 * @param {Function} fn Callback.
	 */
	function wcgsReady(fn) {
		if (document.readyState === 'loading') {
			document.addEventListener('DOMContentLoaded', fn);
		} else {
			setTimeout(fn);
		}
	}

	/**
	 * Listen to an event that WooCommerce, themes or other plugins may fire
	 * through jQuery's .trigger(), which addEventListener never sees. Uses the
	 * page's jQuery when there is one (WooCommerce loads it), native otherwise;
	 * this script does not depend on jQuery.
	 * Returns an unbind function.
	 *
	 * @param {Document|Element} target   Element the listener is bound to.
	 * @param {string}           type     Event type.
	 * @param {string}           selector Delegation selector.
	 * @param {Function}         handler  Called with `this` as the matched element.
	 * @return {Function} Unbind.
	 */
	function onBridged(target, type, selector, handler) {
		var jq = window.jQuery;
		if (jq) {
			// jQuery's own listener also receives native events: bind it only.
			var wrapped = function (e) {
				return handler.call(this, e);
			};
			jq(target).on(type + '.wcgs', selector, wrapped);
			return function () {
				jq(target).off(type + '.wcgs', selector, wrapped);
			};
		}
		var listener = function (e) {
			var matched = e.target && e.target.closest ? e.target.closest(selector) : null;
			if (!matched || (target !== document && !target.contains(matched))) {
				return;
			}
			handler.call(matched, e);
		};
		target.addEventListener(type, listener);
		return function () {
			target.removeEventListener(type, listener);
		};
	}

	/**
	 * Value of an input or select, like jQuery's .val() on the first element
	 * of a set (undefined when there is none).
	 *
	 * @param {?Element} el Element.
	 * @return {*} Value.
	 */
	function wcgsVal(el) {
		if (!el) {
			return undefined;
		}
		if ('SELECT' === el.nodeName) {
			return wcgsSelectVal(el);
		}
		return el.value;
	}

	/**
	 * jQuery's .val() of a select: the selected, enabled option's value, null
	 * when a single select has none, an array for a multiple select.
	 *
	 * @param {HTMLSelectElement} select Select.
	 * @return {?string|string[]} Value.
	 */
	function wcgsSelectVal(select) {
		var options = select.options;
		var index = select.selectedIndex;
		var one = 'select-one' === select.type;
		var values = one ? null : [];
		var max = one ? index + 1 : options.length;
		var i = index < 0 ? max : one ? index : 0;
		for (; i < max; i++) {
			var option = options[i];
			if ((option.selected || i === index) && !option.disabled && (!option.parentNode.disabled || 'OPTGROUP' !== option.parentNode.nodeName)) {
				if (one) {
					return option.value;
				}
				values.push(option.value);
			}
		}
		return values;
	}

	/**
	 * The first `selector` inside the closest `ancestor` of an element (jQuery:
	 * `$(el).parents(ancestor).find(selector)`, first element).
	 *
	 * @param {Element} el       Element.
	 * @param {string}  ancestor Ancestor selector.
	 * @param {string}  selector Descendant selector.
	 * @return {?Element} Element.
	 */
	function wcgsClosestFind(el, ancestor, selector) {
		var parent = el.parentElement ? el.parentElement.closest(ancestor) : null;
		return parent ? parent.querySelector(selector) : null;
	}

	/**
	 * A jQuery .data() value read from a data-* attribute: "true", "false",
	 * "null", numbers and JSON are converted.
	 *
	 * @param {?string} data Attribute value.
	 * @return {*} Value.
	 */
	function wcgsDataValue(data) {
		if (null === data) {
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
			} catch (e) {
				return data;
			}
		}
		return data;
	}

	// jQuery's .show()/.hide(): .hide() remembers the inline display .show() restores.
	var wcgsStoredDisplay = new WeakMap();
	var wcgsDefaultDisplays = {};

	/**
	 * The display an element of this type gets by default (jQuery's
	 * getDefaultDisplay()).
	 *
	 * @param {Element} el Element.
	 * @return {string} Display.
	 */
	function wcgsDefaultDisplay(el) {
		var nodeName = el.nodeName;
		var display = wcgsDefaultDisplays[nodeName];
		if (display) {
			return display;
		}
		var temp = document.body.appendChild(document.createElement(nodeName));
		display = window.getComputedStyle(temp).display;
		temp.parentNode.removeChild(temp);
		if ('none' === display) {
			display = 'block';
		}
		wcgsDefaultDisplays[nodeName] = display;
		return display;
	}

	/**
	 * jQuery's .hide().
	 *
	 * @param {Element} el Element.
	 */
	function wcgsHide(el) {
		var display = el.style.display;
		if ('none' !== display) {
			wcgsStoredDisplay.set(el, display);
			el.style.display = 'none';
		}
	}

	/**
	 * jQuery's .show(): restores the display .hide() stored, or gives an
	 * element a stylesheet hides (WordPress's `.hidden`) its default display.
	 *
	 * @param {Element} el Element.
	 */
	function wcgsShow(el) {
		var value = null;
		if ('none' === el.style.display) {
			value = wcgsStoredDisplay.get(el) || null;
			if (!value) {
				el.style.display = '';
			}
		}
		if ('' === el.style.display && el.isConnected && 'none' === window.getComputedStyle(el).display) {
			value = wcgsDefaultDisplay(el);
		}
		if (null !== value) {
			el.style.display = value;
		}
	}

	/**
	 * Element siblings matching a selector (jQuery's .siblings( selector )).
	 *
	 * @param {Element} el       Element.
	 * @param {string}  selector Selector.
	 * @return {Element[]} Siblings.
	 */
	function wcgsSiblings(el, selector) {
		return Array.prototype.filter.call(el.parentNode ? el.parentNode.children : [], function (sibling) {
			return sibling !== el && sibling.matches(selector);
		});
	}

	/**
	 * A variation's `.wcgs-gallery-items` lists: `'.wcgs-gallery-items' + variationID`
	 * in jQuery, whose selector engine accepts an ID that starts with a digit
	 * (querySelector doesn't).
	 *
	 * @param {string} variationID `#` and the variation ID.
	 * @return {Element[]} Lists.
	 */
	function wcgsGalleryItems(variationID) {
		var id = String(variationID).slice(1);
		return Array.prototype.filter.call(document.querySelectorAll('.wcgs-gallery-items'), function (list) {
			return list.id === id;
		});
	}

	/**
	 * Elements matching `selector` in the `<p>` right after a variation's
	 * gallery list (its buttons).
	 *
	 * @param {string} variationID `#` and the variation ID.
	 * @param {string} selector    Selector.
	 * @return {Element[]} Elements.
	 */
	function wcgsNextP(variationID, selector) {
		var found = [];
		wcgsGalleryItems(variationID).forEach(function (list) {
			var next = list.nextElementSibling;
			if (next && next.matches('p')) {
				Array.prototype.push.apply(found, next.querySelectorAll(selector));
			}
		});
		return found;
	}

	/**
	 * Append HTML to each element (jQuery's .append( html )).
	 *
	 * @param {Element[]|NodeList} elements Elements.
	 * @param {string}             html     HTML.
	 */
	function wcgsAppend(elements, html) {
		Array.prototype.forEach.call(elements, function (el) {
			el.insertAdjacentHTML('beforeend', html);
		});
	}

	/**
	 * Write a variation's gallery IDs into its hidden `.wcgs-gallery` input
	 * (empty when there are none)
	 * and fire a bubbling `change`, which WooCommerce's (jQuery) listener
	 * takes as "this variation needs saving".
	 *
	 * @param {string} variationID `#` and the variation ID.
	 * @param {Array}  ids         Attachment IDs.
	 */
	function wcgsSetGallery(variationID, ids) {
		var inputs = [];
		wcgsGalleryItems(variationID).forEach(function (list) {
			var wrapper = list.parentElement ? list.parentElement.closest('.woocommerce_variable_attributes') : null;
			if (wrapper) {
				Array.prototype.forEach.call(wrapper.querySelectorAll('.wcgs-gallery'), function (input) {
					if (-1 === inputs.indexOf(input)) {
						inputs.push(input);
					}
				});
			}
		});
		var value = ids.length ? JSON.stringify(ids) : '';
		inputs.forEach(function (input) {
			input.value = value;
		});
		inputs.forEach(function (input) {
			input.dispatchEvent(new Event('change', { bubbles: true }));
		});
	}

	/**
	 * The video link in an attachment's compat fields (the media modal's
	 * `.compat-field-wcgs_video` input).
	 *
	 * @param {string} compatItem Compat fields HTML.
	 * @return {string|undefined} Video link.
	 */
	function wcgsCompatVideoLink(compatItem) {
		var template = document.createElement('template');
		template.innerHTML = compatItem;
		var input = template.content.querySelector('.compat-field-wcgs_video input');
		return input ? input.value : undefined;
	}

	/**
	 * Show the video fields of an attachment the media modal hadn't loaded yet.
	 *
	 * The product image ("featured image") modal preselects the current image
	 * as a bare model and fetches it, then builds the sidebar straight away.
	 * Core's AttachmentCompat view (the fields block that holds "Video Link")
	 * renders when it is created or when the model is added to a collection,
	 * never when `compat` arrives later. So an image older than the library's
	 * first page showed no video fields until another image was selected and
	 * the first one again. This draws the block once `compat` comes in, and
	 * only while it is still empty: core sets `compat` again after every
	 * field save, and re-rendering then would wipe what is being typed.
	 * Idempotent; Pro uses the same flag.
	 *
	 * @since 4.1.0
	 */
	function wcgsPatchAttachmentCompat() {
		var media = window.wp && window.wp.media;
		if (!media || !media.view || typeof media.view.AttachmentCompat !== 'function') {
			return;
		}
		var Compat = media.view.AttachmentCompat;
		if (Compat.wcgsLateCompat) {
			return;
		}
		var Patched = Compat.extend({
			initialize: function () {
				Compat.prototype.initialize.apply(this, arguments);
				this.listenTo(this.model, 'change:compat', this.wcgsRenderLateCompat);
			},
			wcgsRenderLateCompat: function () {
				if (!this.el.firstChild) {
					this.render();
				}
			},
		});
		// Backbone's extend() copies static props, so later subclasses keep the flag.
		Patched.wcgsLateCompat = true;
		media.view.AttachmentCompat = Patched;
	}

	// The media scripts may print before or after this one; modal views are
	// only built on a click, after DOM ready.
	wcgsPatchAttachmentCompat();
	wcgsReady(wcgsPatchAttachmentCompat);

	/**
	 * Drag to reorder, in place of jQuery UI Sortable (which this plugin no
	 * longer loads). As with its defaults, a left-button press that moves 1px
	 * starts a drag; the dragged element itself follows the pointer
	 * (absolute, z-index 1000, class `ui-sortable-helper`) while a
	 * placeholder (`ui-sortable-placeholder` plus `options.placeholder`) holds
	 * its slot; the window scrolls near its edges; on release the element
	 * takes the placeholder's place and the click that ends the drag is
	 * swallowed. Lists are found from the pressed element, so lists added
	 * later (WooCommerce loads variations by AJAX) work too.
	 *
	 * @param {Document|Element} root    Element the mousedown listener is bound to.
	 * @param {Object}           options {
	 *     isList( el ): whether el is a sortable list,
	 *     items: selector a list's children must match to be sortable (all when empty),
	 *     cancel: selector of elements a drag can't start from,
	 *     placeholder: placeholder class(es),
	 *     tolerance: 'intersect' (pointer past the item's middle) or 'pointer',
	 *     update( list ): after a drop that changed the order,
	 *     stop( list ): after every drop.
	 * }
	 */
	function wcgsSortable(root, options) {
		var drag = null;
		var noClick = null;

		function isItem(list, el) {
			return el.parentNode === list && (!options.items || el.matches(options.items));
		}

		function pageRect(el) {
			var rect = el.getBoundingClientRect();
			return {
				left: rect.left + window.pageXOffset,
				top: rect.top + window.pageYOffset,
				width: rect.width,
				height: rect.height
			};
		}

		// Whether the items flow in rows: jQuery UI checks floated or inline
		// items; a grid or a flex row counts too, so a grid sorts sideways.
		function isFloating(list, item) {
			var listStyle = window.getComputedStyle(list);
			var itemStyle = window.getComputedStyle(item);
			return /left|right/.test(itemStyle.cssFloat) ||
				/inline|table-cell/.test(itemStyle.display) ||
				/grid/.test(listStyle.display) ||
				(/flex/.test(listStyle.display) && /^row/.test(listStyle.flexDirection));
		}

		function start() {
			var item = drag.item;
			var style = item.style;
			var computed = window.getComputedStyle(item);
			var rect = pageRect(item);
			drag.started = true;
			drag.stored = {
				width: style.width,
				height: style.height,
				position: style.position,
				top: style.top,
				left: style.left,
				zIndex: style.zIndex
			};
			drag.prev = item.previousElementSibling;
			drag.floating = isFloating(drag.list, item);
			// Where the element was grabbed.
			drag.grabX = drag.startX - rect.left;
			drag.grabY = drag.startY - rect.top;
			// Keep its size once it leaves the flow.
			if (!style.width) {
				style.width = computed.width;
			}
			if (!style.height) {
				style.height = computed.height;
			}
			style.position = 'absolute';
			style.left = '0px';
			style.top = '0px';
			style.zIndex = '1000';
			item.classList.add('ui-sortable-helper');
			drag.placeholder = document.createElement(item.nodeName);
			drag.placeholder.className = 'ui-sortable-placeholder ' + (options.placeholder || '');
			item.parentNode.insertBefore(drag.placeholder, item.nextSibling);
			// Page position of the element at left/top 0, the origin of its offsets.
			var origin = pageRect(item);
			drag.originX = origin.left;
			drag.originY = origin.top;
		}

		function scroll(e) {
			var scrollX = window.pageXOffset;
			var scrollY = window.pageYOffset;
			var docEl = document.documentElement;
			if (e.pageY - scrollY < 20) {
				window.scrollTo(scrollX, scrollY - 20);
			} else if (docEl.clientHeight - (e.pageY - scrollY) < 20) {
				window.scrollTo(scrollX, scrollY + 20);
			}
			scrollY = window.pageYOffset;
			if (e.pageX - scrollX < 20) {
				window.scrollTo(scrollX - 20, scrollY);
			} else if (docEl.clientWidth - (e.pageX - scrollX) < 20) {
				window.scrollTo(scrollX + 20, scrollY);
			}
		}

		function over(x, reference, size) {
			return x >= reference && x < reference + size;
		}

		function rearrange(e, vertical, horizontal) {
			var list = drag.list;
			var placeholder = drag.placeholder;
			var items = Array.prototype.filter.call(list.children, function (el) {
				return isItem(list, el) && el !== placeholder;
			});
			for (var i = items.length - 1; i >= 0; i--) {
				var el = items[i];
				if (el === drag.item) {
					continue;
				}
				var rect = pageRect(el);
				if (!over(e.pageY, rect.top, rect.height) || !over(e.pageX, rect.left, rect.width)) {
					continue;
				}
				// 2: moving down or right, 1: up or left.
				var intersection = drag.floating ? ('right' === horizontal || 'down' === vertical ? 2 : 1) : (vertical && ('down' === vertical ? 2 : 1));
				if (!intersection) {
					continue;
				}
				if ((1 === intersection ? placeholder.nextElementSibling : placeholder.previousElementSibling) === el) {
					continue;
				}
				if ('pointer' !== options.tolerance) {
					var bottomHalf = over(e.pageY, rect.top + rect.height / 2, rect.height);
					var rightHalf = over(e.pageX, rect.left + rect.width / 2, rect.width);
					var sides = drag.floating && horizontal ?
						('right' === horizontal && rightHalf) || ('left' === horizontal && !rightHalf) :
						vertical && (('down' === vertical && bottomHalf) || ('up' === vertical && !bottomHalf));
					if (!sides) {
						break;
					}
				}
				list.insertBefore(placeholder, 1 === intersection ? el : el.nextSibling);
				break;
			}
		}

		function onMove(e) {
			if (0 === e.buttons) {
				// The button was released outside the window.
				onUp(e);
				return;
			}
			if (!drag.started) {
				if (Math.max(Math.abs(e.pageX - drag.startX), Math.abs(e.pageY - drag.startY)) < 1) {
					return;
				}
				start();
			}
			e.preventDefault();
			scroll(e);
			if (null === drag.lastX) {
				drag.lastX = e.pageX;
				drag.lastY = e.pageY;
			}
			var dx = e.pageX - drag.lastX;
			var dy = e.pageY - drag.lastY;
			var vertical = 0 !== dy && (dy > 0 ? 'down' : 'up');
			var horizontal = 0 !== dx && (dx > 0 ? 'right' : 'left');
			drag.item.style.left = (e.pageX - drag.grabX - drag.originX) + 'px';
			drag.item.style.top = (e.pageY - drag.grabY - drag.originY) + 'px';
			rearrange(e, vertical, horizontal);
			drag.lastX = e.pageX;
			drag.lastY = e.pageY;
		}

		function onUp(e) {
			document.removeEventListener('mousemove', onMove);
			document.removeEventListener('mouseup', onUp);
			var current = drag;
			drag = null;
			if (!current.started) {
				return;
			}
			if (e.target === current.target) {
				noClick = e.target;
			}
			var item = current.item;
			var list = current.list;
			var placeholder = current.placeholder;
			if (placeholder.parentNode && item.parentNode) {
				placeholder.parentNode.insertBefore(item, placeholder);
			}
			Object.keys(current.stored).forEach(function (key) {
				var value = current.stored[key];
				item.style[key] = 'auto' === value || 'static' === value ? '' : value;
			});
			item.classList.remove('ui-sortable-helper');
			if (placeholder.parentNode) {
				placeholder.parentNode.removeChild(placeholder);
			}
			if ((current.prev !== item.previousElementSibling || list !== item.parentNode) && options.update) {
				options.update(list);
			}
			if (options.stop) {
				options.stop(list);
			}
		}

		root.addEventListener('mousedown', function (e) {
			noClick = null;
			if (drag || 0 !== e.button) {
				return;
			}
			if (options.cancel && e.target.closest && e.target.closest(options.cancel)) {
				return;
			}
			var item = null;
			for (var node = e.target; node && node !== root && 1 === node.nodeType; node = node.parentNode) {
				var parent = node.parentNode;
				if (parent && 1 === parent.nodeType && options.isList(parent) && isItem(parent, node)) {
					item = node;
					break;
				}
			}
			if (!item) {
				return;
			}
			drag = {
				list: item.parentNode,
				item: item,
				target: e.target,
				startX: e.pageX,
				startY: e.pageY,
				started: false,
				lastX: null,
				lastY: null
			};
			document.addEventListener('mousemove', onMove);
			document.addEventListener('mouseup', onUp);
			// No text selection or native image drag.
			e.preventDefault();
		});

		// The click that ends a drag doesn't count as one.
		document.addEventListener('click', function (e) {
			if (noClick && e.target === noClick) {
				noClick = null;
				e.preventDefault();
				e.stopImmediatePropagation();
			}
		}, true);
	}


	/*
	 * The images of a variation gallery: its hidden field holds JSON "[12,34]"
	 * (older data may hold "12,34").
	 */
	function readGallery(field) {
		var value = String(wcgsVal(field) || '').trim().replace(/^\[|\]$/g, '');
		if (value === '') {
			return [];
		}
		return value.split(',').map(function (id) {
			return parseInt(id, 10);
		}).filter(function (id) {
			return id > 0;
		});
	}

	/*
	 * Store a media selection in a variation gallery's field (all of it, as
	 * 3.x did) and show its first `data-limit` images (2 in the free
	 * version), with the "Upgrade to Pro" notice when it holds more.
	 */
	function renderGallery(variationID, models) {
		var lists = wcgsGalleryItems(variationID);
		var limit = lists.length ? parseInt(lists[0].getAttribute('data-limit'), 10) || 0 : 0;
		var ids = [];
		lists.forEach(function (list) {
			list.textContent = '';
		});
		models.forEach(function (attachment) {
			var item = attachment.toJSON();
			ids.push(item.id);
			if (limit && ids.length > limit) {
				return;
			}
			var wcgsCompat = item.compat && item.compat.item ? item.compat.item : '';
			var videoLink = wcgsCompatVideoLink(wcgsCompat) || '';
			var hasVideo = videoLink.length > 0;
			var sizes = item.sizes || {};
			var itemUrl = sizes.thumbnail ? sizes.thumbnail.url : (sizes.full ? sizes.full.url : item.url);
			lists.forEach(function (list) {
				var image = document.createElement('div');
				image.className = 'wcgs-image';
				image.innerHTML = '<img style="max-width:100%;display:inline-block;" /><div class="wcgs-image-remover"><span class="dashicons dashicons-no"></span></div>';
				image.setAttribute('data-attachmentid', item.id);
				image.querySelector('img').setAttribute('src', itemUrl);
				if (hasVideo) {
					image.classList.add('wcgs-video');
					image.insertAdjacentHTML('beforeend', '<div class="wcgs-video-icons"><i class="dashicons dashicons-video-alt3"></i></div>');
				}
				list.appendChild(image);
			});
		});
		wcgsSetGallery(variationID, ids);
		var overLimit = !!(limit && models.length > limit);
		wcgsNextP(variationID, '.wcgs-upload-image').forEach(ids.length === 0 ? wcgsShow : wcgsHide);
		wcgsNextP(variationID, '.wcgs-edit, .wcgs-remove-all-images, .wcgs-upload-more-image').forEach(ids.length > 0 ? wcgsShow : wcgsHide);
		wcgsNextP(variationID, '.wcgs-pro-notice').forEach(function (notice) {
			notice.classList.toggle('hidden', !overLimit);
			(overLimit ? wcgsShow : wcgsHide)(notice);
		});
	}

	/*
	 * `#` and the ID of the variation an element is in.
	 */
	function variationSelector(element) {
		return '#' + wcgsVal(wcgsClosestFind(element, '.woocommerce_variation', '.variable_post_id'));
	}

	/*
	 * The hidden gallery field of the variation an element is in.
	 */
	function galleryField(element) {
		return wcgsClosestFind(element, '.woocommerce_variable_attributes', '.wcgs-gallery');
	}

	wcgsReady(function () {
		// Every delegated click handler here goes through onBridged(): the row
		// handler further down must see clicks WooCommerce fires through jQuery,
		// and jQuery builds one handler queue per click, so that handler still
		// runs after one that removes the clicked element (the single remover).

		/*
		* Upload image(s) event
		*/
		onBridged(document, 'click', '.wcgs-upload-image', function (e) {
			e.preventDefault();
			var variationID = variationSelector(this);
			var wcgsGalleryUploader = wp.media({
				library: {
					type: 'image'
				},
				frame: 'post',
				state: 'gallery',
				multiple: true
			});
			wcgsGalleryUploader.open();
			// The button shows only while the gallery is empty.
			wcgsGalleryUploader.on('update', function (selection) {
				renderGallery(variationID, selection.models);
			});
		});

		/*
		* Add more image and edit gallery events
		*/
		onBridged(document, 'click', '.wcgs-upload-more-image, .wcgs-edit', function (e) {
			e.preventDefault();
			var variationID = variationSelector(this);
			var isAddMore = this.classList.contains('wcgs-upload-more-image');
			var current = readGallery(galleryField(this));
			window.wp.media.gallery.edit('[gallery ids="' + current.join(',') + '"]').on('update', function (selection) {
				renderGallery(variationID, selection.models);
			});
			if (isAddMore) {
				// Open the frame's "Add to Gallery" library. The wp.media menu items are
				// <button>s, so click() runs their (jQuery-bound) handlers as .click() did.
				Array.prototype.forEach.call(document.querySelectorAll('.media-menu-item'), function (menuItem) {
					if (-1 !== menuItem.textContent.indexOf('Add to Gallery')) {
						menuItem.click();
					}
				});
			}
		});

		/*
		 * Remove image event
		 */
		onBridged(document, 'click', '.wcgs-remove-all-images', function (e) {
			e.preventDefault();
			var variationID = variationSelector(this);
			wcgsGalleryItems(variationID).forEach(function (list) {
				Array.prototype.forEach.call(list.querySelectorAll('.wcgs-image'), function (image) {
					image.remove();
				});
			});
			wcgsSetGallery(variationID, []);
			wcgsHide(this);
			wcgsSiblings(this, '.wcgs-upload-more-image').forEach(wcgsHide);
			wcgsSiblings(this, '.wcgs-edit').forEach(wcgsHide);
			wcgsSiblings(this, '.wcgs-upload-image').forEach(wcgsShow);
			wcgsSiblings(this, '.wcgs-pro-notice').forEach(wcgsHide);
		});

		// Single remover
		onBridged(document, 'click', '.wcgs-image-remover', function (e) {
			e.preventDefault();
			var variationID = variationSelector(this);
			var image = this.parentElement && this.parentElement.matches('.wcgs-image') ? this.parentElement : null;
			var attachmentID = image ? parseInt(wcgsDataValue(image.getAttribute('data-attachmentid')), 10) : NaN;
			var wcgsAttachmentArr = readGallery(galleryField(this));
			var index = wcgsAttachmentArr.indexOf(attachmentID);
			if (index > -1) {
				wcgsAttachmentArr.splice(index, 1);
			}
			if (image) {
				image.remove();
			}
			wcgsSetGallery(variationID, wcgsAttachmentArr);

			var lists = wcgsGalleryItems(variationID);
			var limit = lists.length ? parseInt(lists[0].getAttribute('data-limit'), 10) || 0 : 0;
			var shown = 0;
			lists.forEach(function (list) {
				shown += list.querySelectorAll('.wcgs-image').length;
			});
			// A stored image beyond the limit moves up: draw the gallery again.
			if (limit && wcgsAttachmentArr.length > shown && window.wp && wp.media) {
				var models = wcgsAttachmentArr.map(function (id) {
					return wp.media.attachment(id);
				});
				// Like $.when(...).always(): draw once the fetches are done, whether or not they worked.
				Promise.all(models.map(function (model) {
					return Promise.resolve(model.fetch()).then(null, function () {
						return null;
					});
				})).then(function () {
					renderGallery(variationID, models);
				});
				return;
			}
			wcgsNextP(variationID, '.wcgs-pro-notice').forEach(limit && wcgsAttachmentArr.length > limit ? wcgsShow : wcgsHide);
			if (wcgsAttachmentArr.length === 0) {
				wcgsNextP(variationID, '.wcgs-upload-image').forEach(wcgsShow);
				wcgsNextP(variationID, '.wcgs-edit, .wcgs-remove-all-images, .wcgs-upload-more-image').forEach(wcgsHide);
			}
		});

		/*
		 * Drag the variation gallery's images to reorder them (jQuery UI
		 * Sortable before, printed with each variation): saves the new order.
		 * The shown images come first; the stored ones beyond them keep their order.
		 */
		wcgsSortable(document, {
			isList: function (el) {
				return el.matches('.wcgs-gallery-items');
			},
			cancel: 'input, textarea, button, select, option',
			placeholder: 'ui-state-highlight',
			tolerance: 'intersect',
			stop: function (list) {
				var variableID = variationSelector(list);
				var allIds = readGallery(galleryField(list));
				var newWcgsArr = [];
				wcgsGalleryItems(variableID).forEach(function (items) {
					Array.prototype.forEach.call(items.querySelectorAll('.wcgs-image'), function (image) {
						newWcgsArr.push(wcgsDataValue(image.getAttribute('data-attachmentid')));
					});
				});
				wcgsSetGallery(variableID, newWcgsArr.concat(allIds.slice(newWcgsArr.length)));
			}
		});

		/**
		 * Whether an attachment in WooCommerce core's variation gallery has a video.
		 * An attachment the media modal has loaded is read from its compat fields
		 * (they follow a video link edited there); any other from the IDs the
		 * server listed in `.wcgs-core-gallery-video-ids`.
		 *
		 * @param {string}   id            Attachment ID.
		 * @param {string[]} savedVideoIds Saved attachment IDs that have a video.
		 * @return {boolean} Whether the attachment has a video link.
		 */
		function wcgsCoreAttachmentHasVideo(id, savedVideoIds) {
			var hasVideo = savedVideoIds.indexOf(id) !== -1;
			if (window.wp && wp.media && typeof wp.media.attachment === 'function') {
				var compat = wp.media.attachment(id).get('compat');
				if (compat && typeof compat.item === 'string') {
					var videoLink = wcgsCompatVideoLink('<table>' + compat.item + '</table>');
					hasVideo = !!(videoLink && videoLink.trim().length);
				}
			}
			return hasVideo;
		}

		/**
		 * Saved attachment IDs with a video in a variation row (core gallery mode).
		 *
		 * @param {Element} variation Variation row.
		 * @return {string[]} Attachment IDs.
		 */
		function wcgsCoreSavedVideoIds(variation) {
			return String(wcgsVal(variation.querySelector('.wcgs-core-gallery-video-ids')) || '').split(',');
		}

		/**
		 * Put the video icon on the thumbnails and the large image of WooCommerce
		 * core's variation gallery field that have a video. Core rebuilds its
		 * thumbnails and swaps the large image, so this runs after each change.
		 *
		 * @param {Element} variation Variation row.
		 */
		function wcgsMarkCoreVideos(variation) {
			var savedVideoIds = wcgsCoreSavedVideoIds(variation);
			Array.prototype.forEach.call(variation.querySelectorAll('.wc-variation-gallery-thumb'), function (thumb) {
				var id = String(thumb.getAttribute('data-attachment_id') || '');
				thumb.classList.toggle('wcgs-has-video', '' !== id && wcgsCoreAttachmentHasVideo(id, savedVideoIds));
			});
			Array.prototype.forEach.call(variation.querySelectorAll('.wc-variation-gallery-field__hero'), function (hero) {
				var heroImg = hero.querySelector('.wc-variation-gallery-field__hero-img');
				var heroId = String((heroImg && heroImg.getAttribute('data-id')) || '');
				hero.classList.toggle('wcgs-has-video', '' !== heroId && wcgsCoreAttachmentHasVideo(heroId, savedVideoIds));
			});
		}

		// Core shows the clicked thumbnail as the large image without a change event.
		onBridged(document, 'click', '.wc-variation-gallery-thumb__button', function () {
			var variation = this.closest('.woocommerce_variation');
			if (variation) {
				wcgsMarkCoreVideos(variation);
			}
		});

		// Image and video count badge in the variation row header.
		// WooCommerce fires `change` in the rows through jQuery.
		onBridged(document, 'change', '.woocommerce_variation', function () {
			Array.prototype.forEach.call(document.querySelectorAll('.woocommerce_variation'), function (_this) {
				var variationID = '#' + wcgsVal(_this.querySelector('.variable_post_id'));
				var legacyItems = wcgsGalleryItems(variationID);
				var coreIdsInput = _this.querySelector('.wc-variation-gallery-image-ids');
				var $item_length = 0;
				var $video_length = 0;
				// Core's field can show next to the plugin's when the site turns the core gallery off for the plugin.
				wcgsMarkCoreVideos(_this);
				if (legacyItems.length) {
					legacyItems.forEach(function (list) {
						$video_length += list.querySelectorAll(':scope .wcgs-image .wcgs-video-icons').length;
						$item_length += list.querySelectorAll('.wcgs-image').length;
					});
					var upload_image_id = wcgsVal(_this.querySelector('.upload_image_id'));
					if (upload_image_id && upload_image_id != '0') {
						$item_length = $item_length + 1;
					}
				} else if (coreIdsInput) {
					// WooCommerce core's variation gallery: its hidden input lists the
					// variation image followed by the gallery.
					var savedVideoIds = wcgsCoreSavedVideoIds(_this);
					var coreIds = String(wcgsVal(coreIdsInput) || '').split(',').filter(function (id) {
						return /^\d+$/.test(id.trim()) && '0' !== id.trim();
					});
					$item_length = coreIds.length;
					coreIds.forEach(function (id) {
						if (wcgsCoreAttachmentHasVideo(id.trim(), savedVideoIds)) {
							$video_length++;
						}
					});
				} else {
					return;
				}
				var $image_length = $item_length - $video_length;
				if (_this.querySelectorAll('.wcgs-variation-number').length == 0 && $item_length > 0) {
					wcgsAppend(_this.querySelectorAll('h3'), '<span class="wcgs-variation-number"><span class="image-count">' + $image_length + ' Image</span> <span class="video-count">' + $video_length + ' Video</span></span>');
				}
				if ($item_length > 0) {
					var $image_length_content = $image_length > 1 ? $image_length + " Images" : $image_length + " Image";
					var $video_length_content = $video_length > 1 ? $video_length + " Videos" : $video_length + " Video";
					Array.prototype.forEach.call(_this.querySelectorAll(':scope h3 .image-count'), function (count) {
						count.innerHTML = $image_length_content;
						count.classList.toggle('hidden', $image_length < 1);
					});
					Array.prototype.forEach.call(_this.querySelectorAll(':scope h3 .video-count'), function (count) {
						count.innerHTML = $video_length_content;
						count.classList.toggle('hidden', $video_length < 1);
					});
				} else {
					// Every image was removed: hide the stale counts.
					Array.prototype.forEach.call(_this.querySelectorAll(':scope h3 .image-count, :scope h3 .video-count'), function (count) {
						count.classList.add('hidden');
					});
				}
			});
		});
		// Variation gallery show under variation image
		// (bridged: WooCommerce clicks `a.sale_schedule` in a row through jQuery when it loads the rows).
		onBridged(document, 'click', '.woocommerce_variation', function () {
			var galleryHTML = this.querySelectorAll('.wcgs-variation-gallery');
			var galleryHTML_length = this.querySelectorAll(':scope .wcgs-variation-gallery+.form-row.form-row-full.options').length;
			if (!galleryHTML_length) {
				var firstOptions = this.querySelector('.form-row.form-row-full.options');
				if (firstOptions) {
					Array.prototype.forEach.call(galleryHTML, function (gallery) {
						firstOptions.parentNode.insertBefore(gallery, firstOptions);
					});
				}
			}
		});
	});
})();

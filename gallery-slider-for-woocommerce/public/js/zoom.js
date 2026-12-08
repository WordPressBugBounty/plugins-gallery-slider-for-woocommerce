/*!-----------------------------------------------------
 * xZoom v1.0.15 modified by shapedplugin
 * (c) 2013 by Azat Ahmedov & Elman Guseynov
 * https://github.com/payalord
 * https://dribbble.com/elmanvebs
 * Apache License 2.0
 *------------------------------------------------------*/
window.requestAnimFrame = (function(){
    return window.requestAnimationFrame ||
    window.webkitRequestAnimationFrame ||
    window.mozRequestAnimationFrame ||
    window.oRequestAnimationFrame ||
    window.msRequestAnimationFrame ||
    function(callback){
      window.setTimeout(callback, 20);
    };
  })();

  function detect_old_ie() {
    if (/MSIE (\d+\.\d+);/.test(navigator.userAgent)) {
     var ieversion=new Number(RegExp.$1);
     if (ieversion>=9)
      return false
     else if (ieversion>=8)
      return true
     else if (ieversion>=7)
      return true
     else if (ieversion>=6)
      return true
     else if (ieversion>=5)
      return true
    } else return false;
  }

  (function () {
    /*
     * DOM helpers. xZoom was a jQuery plugin; each helper below does what the
     * jQuery call it replaces did (jQuery 3.7, as WordPress ships it), so the
     * sizes, positions, inline styles and fades come out the same.
     */
    var pnum = (/[+-]?(?:\d*\.|)\d+(?:[eE][+-]?\d+|)/).source;
    var rcssNum = new RegExp('^(?:([+-])=|)(' + pnum + ')([a-z%]*)$', 'i');
    var rnumnonpx = new RegExp('^(' + pnum + ')(?!px)[a-z%]+$', 'i');
    var rdisplayswap = /^(none|table(?!-c[ea]).+)/;
    var cssExpand = ['Top', 'Right', 'Bottom', 'Left'];
    var cssPrefixes = ['Webkit', 'Moz', 'ms'];
    var emptyStyle = document.createElement('div').style;
    var vendorProps = {};
    var defaultDisplayMap = {};
    // jQuery.cssNumber: properties a bare number is set on without 'px'.
    var cssNumber = {
      animationIterationCount: true, aspectRatio: true, borderImageSlice: true, columnCount: true,
      flexGrow: true, flexShrink: true, fontWeight: true, gridArea: true, gridColumn: true,
      gridColumnEnd: true, gridColumnStart: true, gridRow: true, gridRowEnd: true, gridRowStart: true,
      lineHeight: true, opacity: true, order: true, orphans: true, scale: true, widows: true,
      zIndex: true, zoom: true, fillOpacity: true, floodOpacity: true, stopOpacity: true,
      strokeMiterlimit: true, strokeOpacity: true
    };

    function camelCase(string) {
      return string.replace(/^-ms-/, 'ms-').replace(/-([a-z])/g, function (all, letter) {
        return letter.toUpperCase();
      });
    }

    function finalPropName(name) {
      var capName, i;
      if (vendorProps[name]) return vendorProps[name];
      if (name in emptyStyle) return name;
      capName = name[0].toUpperCase() + name.slice(1);
      i = cssPrefixes.length;
      while (i--) {
        if ((cssPrefixes[i] + capName) in emptyStyle) return vendorProps[name] = cssPrefixes[i] + capName;
      }
      return vendorProps[name] = name;
    }

    function getStyles(elem) {
      var view = elem.ownerDocument.defaultView;
      if (!view || !view.opener) view = window;
      return view.getComputedStyle(elem);
    }

    // A computed style; a detached element gives its inline style (jQuery curCSS).
    function curCSS(elem, name, computed) {
      var ret;
      computed = computed || getStyles(elem);
      if (computed) {
        ret = computed.getPropertyValue(name) || computed[name];
        if (ret === '' && !elem.isConnected) ret = elem.style[name];
      }
      return ret !== undefined ? ret + '' : ret;
    }

    // $(elem).css(name): the computed value, as a string.
    function xcssGet(elem, name, styles) {
      var origName = camelCase(name), val = curCSS(elem, finalPropName(origName), styles);
      if (origName === 'opacity' && val === '') val = '1';
      return val;
    }

    // jQuery.css(elem, name, true): a number, 0 when not numeric.
    function xcssNum(elem, name, styles) {
      return parseFloat(xcssGet(elem, name, styles)) || 0;
    }

    function swap(elem, options, callback) {
      var ret, name, old = {};
      for (name in options) {
        old[name] = elem.style[name];
        elem.style[name] = options[name];
      }
      ret = callback.call(elem);
      for (name in options) elem.style[name] = old[name];
      return ret;
    }

    function boxModelAdjustment(elem, dimension, box, isBorderBox, styles, computedVal) {
      var i = dimension === 'width' ? 1 : 0, extra = 0, delta = 0, marginDelta = 0;
      if (box === (isBorderBox ? 'border' : 'content')) return 0;
      for (; i < 4; i += 2) {
        if (box === 'margin') marginDelta += xcssNum(elem, box + cssExpand[i], styles);
        if (!isBorderBox) {
          delta += xcssNum(elem, 'padding' + cssExpand[i], styles);
          if (box !== 'padding') {
            delta += xcssNum(elem, 'border' + cssExpand[i] + 'Width', styles);
          } else {
            extra += xcssNum(elem, 'border' + cssExpand[i] + 'Width', styles);
          }
        } else {
          if (box === 'content') delta -= xcssNum(elem, 'padding' + cssExpand[i], styles);
          if (box !== 'margin') delta -= xcssNum(elem, 'border' + cssExpand[i] + 'Width', styles);
        }
      }
      if (!isBorderBox && computedVal >= 0) {
        delta += Math.max(0, Math.ceil(
          elem['offset' + dimension[0].toUpperCase() + dimension.slice(1)] - computedVal - delta - extra - 0.5
        )) || 0;
      }
      return delta + marginDelta;
    }

    function getWidthOrHeight(elem, dimension, extra) {
      var styles = getStyles(elem),
        isBorderBox = !!extra && xcssGet(elem, 'boxSizing', styles) === 'border-box',
        valueIsBorderBox = isBorderBox,
        val = curCSS(elem, dimension, styles),
        offsetProp = 'offset' + dimension[0].toUpperCase() + dimension.slice(1);

      if (rnumnonpx.test(val)) {
        if (!extra) return val;
        val = 'auto';
      }
      if ((val === 'auto' || !parseFloat(val) && xcssGet(elem, 'display', styles) === 'inline') && elem.getClientRects().length) {
        isBorderBox = xcssGet(elem, 'boxSizing', styles) === 'border-box';
        valueIsBorderBox = offsetProp in elem;
        if (valueIsBorderBox) val = elem[offsetProp];
      }
      val = parseFloat(val) || 0;
      return (val + boxModelAdjustment(elem, dimension, extra || (isBorderBox ? 'border' : 'content'), valueIsBorderBox, styles, val)) + 'px';
    }

    // The width/height css hook: a hidden element is measured shown.
    function xcssDim(elem, dimension, extra) {
      if (rdisplayswap.test(xcssGet(elem, 'display')) && (!elem.getClientRects().length || !elem.getBoundingClientRect().width)) {
        return swap(elem, {position: 'absolute', visibility: 'hidden', display: 'block'}, function () {
          return getWidthOrHeight(elem, dimension, extra);
        });
      }
      return getWidthOrHeight(elem, dimension, extra);
    }

    // $(elem).width() / .height() (box 'content'), .outerWidth() / .outerHeight() (box 'border').
    // On the window: the viewport without the scrollbar.
    function xsize(elem, dimension, box) {
      if (!elem) return;
      if (elem.window === elem) return elem.document.documentElement['client' + (dimension === 'width' ? 'Width' : 'Height')];
      return parseFloat(xcssDim(elem, dimension, box || 'content'));
    }
    function xwidth(elem) { return xsize(elem, 'width'); }
    function xheight(elem) { return xsize(elem, 'height'); }
    function xouterWidth(elem) { return xsize(elem, 'width', 'border'); }
    function xouterHeight(elem) { return xsize(elem, 'height', 'border'); }

    function setPositiveNumber(value, subtract) {
      var matches = rcssNum.exec(value);
      return matches ? Math.max(0, matches[2] - (subtract || 0)) + (matches[3] || 'px') : value;
    }

    // $(elem).css(name, value); extra 'content' is $(elem).width(value) / .height(value).
    function xstyle(elem, name, value, extra) {
      var origName = camelCase(name), type = typeof value, styles, isBorderBox, subtract, matches;
      name = finalPropName(origName);
      if (value == null || value !== value) return;
      if (type === 'number') value += cssNumber[origName] ? '' : 'px';
      if (origName === 'width' || origName === 'height') {
        styles = getStyles(elem);
        isBorderBox = !!extra && xcssGet(elem, 'boxSizing', styles) === 'border-box';
        subtract = extra ? boxModelAdjustment(elem, origName, extra, isBorderBox, styles) : 0;
        if (subtract && (matches = rcssNum.exec(value)) && (matches[3] || 'px') !== 'px') {
          elem.style[origName] = value;
          value = xcssDim(elem, origName);
        }
        value = setPositiveNumber(value, subtract);
      }
      elem.style[name] = value;
    }

    // $(elem).css({...}).
    function xcss(elem, props) {
      for (var name in props) xstyle(elem, name, props[name]);
    }

    // $(elem).offset().
    function xoffset(elem) {
      var rect, win;
      if (!elem.getClientRects().length) return {top: 0, left: 0};
      rect = elem.getBoundingClientRect();
      win = elem.ownerDocument.defaultView;
      return {top: rect.top + win.pageYOffset, left: rect.left + win.pageXOffset};
    }

    // $(elem).position().
    function xposition(elem) {
      var offsetParent, offset, doc, parentOffset = {top: 0, left: 0};
      if (xcssGet(elem, 'position') === 'fixed') {
        offset = elem.getBoundingClientRect();
      } else {
        offset = xoffset(elem);
        doc = elem.ownerDocument;
        offsetParent = elem.offsetParent || doc.documentElement;
        while (offsetParent && (offsetParent === doc.body || offsetParent === doc.documentElement) && xcssGet(offsetParent, 'position') === 'static') {
          offsetParent = offsetParent.parentNode;
        }
        if (offsetParent && offsetParent !== elem && offsetParent.nodeType === 1) {
          parentOffset = xoffset(offsetParent);
          parentOffset.top += xcssNum(offsetParent, 'borderTopWidth');
          parentOffset.left += xcssNum(offsetParent, 'borderLeftWidth');
        }
      }
      return {
        top: offset.top - parentOffset.top - xcssNum(elem, 'marginTop'),
        left: offset.left - parentOffset.left - xcssNum(elem, 'marginLeft')
      };
    }

    // $(elem).parent(): null for none (or a fragment).
    function xparent(elem) {
      var parent = elem.parentNode;
      return parent && parent.nodeType !== 11 ? parent : null;
    }

    // $(parent).append(child): nothing when there is no parent.
    function xappendTo(parent, child) {
      if (parent) parent.appendChild(child);
    }

    // $(elem).attr(name): undefined when missing.
    function xattr(elem, name) {
      var ret = elem.getAttribute(name);
      return ret == null ? undefined : ret;
    }

    // $(elem).attr(name, value): undefined sets nothing, null removes.
    function xsetAttr(elem, name, value) {
      if (value === undefined) return;
      if (value === null) elem.removeAttribute(name); else elem.setAttribute(name, value + '');
    }

    function xclasses(value) {
      return typeof value === 'string' ? value.match(/[^\x20\t\r\n\f]+/g) || [] : [];
    }
    function xaddClass(elem, value) {
      var classes = xclasses(value);
      for (var i = 0; i < classes.length; i++) elem.classList.add(classes[i]);
    }
    function xremoveClass(elem, value) {
      var classes = xclasses(value);
      for (var i = 0; i < classes.length; i++) elem.classList.remove(classes[i]);
    }

    // $.extend({}, ...): undefined values are skipped.
    function xextend(target) {
      var i, name, options, copy;
      for (i = 1; i < arguments.length; i++) {
        if ((options = arguments[i]) == null) continue;
        for (name in options) {
          copy = options[name];
          if (name === '__proto__' || target === copy) continue;
          if (copy !== undefined) target[name] = copy;
        }
      }
      return target;
    }

    /*
     * Fades: jQuery's fadeTo() / fadeOut(). Each element has its own queue,
     * so a fade waits for the one before it; the opacity tweens with the
     * "swing" easing over the duration; fadeOut() ends with display none and
     * the inline opacity put back.
     */
    function isHiddenWithinTree(elem) {
      return elem.style.display === 'none' || elem.style.display === '' && elem.isConnected && xcssGet(elem, 'display') === 'none';
    }

    function getDefaultDisplay(elem) {
      var temp, doc = elem.ownerDocument, nodeName = elem.nodeName, display = defaultDisplayMap[nodeName];
      if (display) return display;
      temp = doc.body.appendChild(doc.createElement(nodeName));
      display = xcssGet(temp, 'display');
      temp.parentNode.removeChild(temp);
      if (display === 'none') display = 'block';
      defaultDisplayMap[nodeName] = display;
      return display;
    }

    // jQuery showHide(): show or hide, remembering the display a hide overwrote.
    function showHide(elem, show) {
      var value = null, display = elem.style.display;
      if (show) {
        if (display === 'none') {
          value = elem.wcgs_xzoom_display || null;
          if (!value) elem.style.display = '';
        }
        if (elem.style.display === '' && isHiddenWithinTree(elem)) value = getDefaultDisplay(elem);
      } else if (display !== 'none') {
        value = 'none';
        elem.wcgs_xzoom_display = display;
      }
      if (value != null) elem.style.display = value;
    }

    function xqueue(elem, fn) {
      var queue = elem.wcgs_xzoom_fx || (elem.wcgs_xzoom_fx = []);
      queue.push(fn);
      if (queue[0] !== 'inprogress') xdequeue(elem);
    }

    function xdequeue(elem) {
      var queue = elem.wcgs_xzoom_fx || [], fn = queue.shift();
      if (fn === 'inprogress') fn = queue.shift();
      if (fn) {
        queue.unshift('inprogress');
        fn.call(elem);
      }
    }

    function xanimate(elem, value, duration, callback) {
      xqueue(elem, function () {
        var hide = value === 'hide', hidden = hide && isHiddenWithinTree(elem), orig, tween = null, parts, result,
          startTime = Date.now();

        // A hide of a hidden element only waits for its callback.
        if (!hidden) {
          if (hide) orig = elem.style.opacity;
          result = parseFloat(xcssGet(elem, 'opacity'));
          tween = {start: !result ? 0 : result};
          parts = rcssNum.exec(hide ? 0 : value);
          tween.end = parts ? +parts[2] : value;
        }

        function tick() {
          var remaining = Math.max(0, startTime + duration - Date.now()),
            percent = 1 - (remaining / duration || 0),
            eased;
          if (tween) {
            eased = duration ? 0.5 - Math.cos(percent * Math.PI) / 2 : percent;
            xstyle(elem, 'opacity', ((tween.end - tween.start) * eased + tween.start) + '');
            if (percent < 1) return true;
          }
          if (hide && !hidden) {
            showHide(elem, false);
            xstyle(elem, 'opacity', orig);
          }
          if (typeof callback === 'function') callback.call(elem);
          xdequeue(elem);
          return false;
        }

        (function schedule() {
          if (tick()) {
            if (document.hidden === false && window.requestAnimationFrame) window.requestAnimationFrame(schedule);
            else window.setTimeout(schedule, 13);
          }
        })();
      });
    }

    // $(elem).fadeTo(duration, opacity).
    function xfadeTo(elem, duration, to, callback) {
      if (isHiddenWithinTree(elem)) {
        xstyle(elem, 'opacity', 0);
        showHide(elem, true);
      }
      xanimate(elem, to, duration, callback);
    }

    // $(elem).fadeOut(duration, callback).
    function xfadeOut(elem, duration, callback) {
      xanimate(elem, 'hide', duration, callback);
    }

    /*
     * $(elem).on(type, fn) for the zoom's own elements. jQuery's .remove()
     * dropped the handlers and the fade queue of everything it removed (even
     * an already detached element), so a late `load` of an image whose zoom
     * was closed did nothing; xremoveNode() does the same.
     */
    function xon(elem, type, fn) {
      elem.addEventListener(type, fn);
      (elem.wcgs_xzoom_events || (elem.wcgs_xzoom_events = [])).push([type, fn]);
    }

    function xcleanData(elem) {
      var events = elem.wcgs_xzoom_events, i;
      if (events) {
        for (i = 0; i < events.length; i++) elem.removeEventListener(events[i][0], events[i][1]);
      }
      delete elem.wcgs_xzoom_events;
      delete elem.wcgs_xzoom_fx;
      delete elem.wcgs_xzoom_display;
    }

    // $(elem).remove().
    function xremoveNode(elem) {
      var all = elem.getElementsByTagName('*'), i;
      xcleanData(elem);
      for (i = 0; i < all.length; i++) xcleanData(all[i]);
      if (elem.parentNode) elem.parentNode.removeChild(elem);
    }

    // $(position) for a '#ID' zoom position.
    function xfind(selector) {
      var match = /^#([\w-]+)$/.exec(selector);
      return match ? document.getElementById(match[1]) : document.querySelector(selector);
    }

    function xobject(mObj, opts) {
      //Properties
      this.wcgs_xzoom = true;
      var current = this;
      var parent;
      var xzoomID = {};
      var sw, sh, mw, mh, moffset, stop, sleft, mtop, mleft, ctop, cleft, mx, my;
      var source, tint, preview, loading, trans, transImg, sobjects = new Array();
      var imageGallery = new Array(), index = 0, cindex = 0;
      var img, imgObj, lens, lensImg;
      var lw, lh, ll, lt, llc, ltc, ocofx, ocofy, cofx, cofy, c1, c2, iwh, scale = 0;
      var imgObjwidth, imgObjheight;
      var flag, u = 0, v = 0, su = 0, sv = 0, lsu = 0, lsv = 0, lu = 0, lv = 0, llu = 0, llv = 0;
      var ie = detect_old_ie(), aie = /MSIE (\d+\.\d+);/.test(navigator.userAgent), iex, iey;
      var active, title = '', caption, caption_container;

      //Adaptive properties
      var wsw, wsh, osw, osh, tsw, tsh, oposition, reverse;//, smoothNormal;

      this.adaptive = function() {
        if (osw == 0 || osh == 0) {
          xstyle(mObj, 'width', '');
          xstyle(mObj, 'height', '');
          osw = xwidth(mObj);
          osh = xheight(mObj);
        }

        xremove();
        wsw = xwidth(window);
        wsh = xheight(window);

        tsw = xwidth(mObj);
        tsh = xheight(mObj);

        var update = false;
        if (osw>wsw || osh>wsh) update = true;

        if (tsw > osw) tsw = osw;
        if (tsh > osh) tsh = osh;
        if (update) {
          xstyle(mObj, 'width', '100%', 'content');
        } else {
          if (osw != 0) xstyle(mObj, 'width', osw, 'content');
        }
        if (oposition != 'fullscreen') if (adaptive_position_fit()) current.options.position = oposition; else current.options.position = current.options.mposition;
        if (!current.options.lensReverse) reverse = current.options.adaptiveReverse && current.options.position == current.options.mposition;
      }

      function spos() {
        var doc = document.documentElement;
        var left = (window.pageXOffset || doc.scrollLeft) - (doc.clientLeft || 0);
        var top = (window.pageYOffset || doc.scrollTop)  - (doc.clientTop || 0);

        return {left: left, top: top};
      }

      function adaptive_position_fit() {
        var moffset = xoffset(mObj);

        if (current.options.zoomWidth == 'auto') mw = tsw; else mw = current.options.zoomWidth; //tsw/osw * current.options.zoomWidth;
        if (current.options.zoomHeight == 'auto') mh = tsh; else mh = current.options.zoomHeight; //tsw/osh * current.options.zoomHeight;

        if (current.options.position.substr(0,1) == '#') xzoomID = xfind(current.options.position); else xzoomID = null;
        if (xzoomID) return true;

        switch(oposition) {
          case 'lens':
          case 'inside':
          return true;
          case 'top':
            stop = moffset.top;
            sleft = moffset.left;
            mtop = stop - mh; //tsh;
            mleft = sleft;
          break;
          case 'left':
            stop = moffset.top;
            sleft = moffset.left;
            mtop = stop;
            mleft = sleft - mw; //tsw;
          break;
          case 'bottom':
            stop = moffset.top;
            sleft = moffset.left;
            mtop = stop + tsh;
            mleft = sleft;
          break;
          case 'right':
          default:
            stop = moffset.top;
            sleft = moffset.left;
            mtop = stop;
            mleft = sleft + tsw;
        }
        if (mleft+mw>wsw || mleft<0) return false; //if (mtop+mh>wsh || mtop<0) return false;
        return true;
      }

      this.xscroll = function(event) {
        // A native event is its own original event.
        var oevent = event.originalEvent || event;
        mx = event.pageX || oevent.pageX;
        my = event.pageY || oevent.pageY;

        event.preventDefault();

        if (event.xscale) {
          scale = event.xscale;
          xscale(mx, my);
        } else {
          var delta = -oevent.detail || oevent.wheelDelta || event.xdelta;
          var x = mx;
          var y = my;
          if (ie) {
            x = iex;
            y = iey;
          }

          if (delta > 0) delta = -0.05; else delta = 0.05;


          scale += delta;
          xscale(x, y);
        }
      }

      function lensShape() {
        if (current.options.lensShape == 'circle' && current.options.position == 'lens') {
          //this function must be called before set_lens()
          lw = lh = Math.max(lw, lh);
          var radius = (lw + Math.max(ltc,llc) * 2) / 2;
          xcss(lens, {'-moz-border-radius': radius, '-webkit-border-radius': radius, 'border-radius': radius});
        }
      }

      function lensOutput(x, y, sx, sy) {
        if (current.options.position == 'lens') {
          if (! current.options.rootOutput) {
            var moffset = xoffset(mObj);
            sleft = moffset.left;
            stop = moffset.top;
          }
          xcss(imgObj, {top: -(y-stop) * cofy + (lh / 2), left: -(x-sleft) * cofx + (lw / 2)});
          if (current.options.bg) {
            xcss(lens, {'background-image': 'url('+xattr(imgObj, 'src')+')', 'background-repeat': 'no-repeat', 'background-position': (-(x-sleft) * cofx + (lw / 2))+'px '+(-(y-stop) * cofy + (lh / 2))+'px'});
            if (sx && sy) xcss(lens, {'background-size': sx+'px '+sy+'px'});
          }
        } else {
          xcss(imgObj, {top: -lt * cofy, left: -ll * cofx});
        }
      }

      function xscale(x, y) {
        if (scale < -30) scale = -30;
        if (scale > 1) scale = 1;
        var cc, iw, ih;

        if (c1 < c2) {
          cc = c1 - (c1 - 1) * scale;
          iw = mw * cc;
          ih = iw / iwh;
        } else {
          cc = c2 - (c2 - 1) * scale;
          ih = mh * cc;
          iw = ih * iwh;
        }

        if (flag) {
          //If smoothMove
          u = x;
          v = y;
          su = iw;
          sv = ih;
        } else {
          if (!flag) {
            lsu = su = iw;
            lsv = sv = ih;
          }
          cofx = iw / sw;
          cofy = ih / sh;
          lw = mw / cofx;
          lh = mh / cofy;
          lensShape();
          set_lens(x, y);

          xstyle(imgObj, 'width', iw, 'content');
          xstyle(imgObj, 'height', ih, 'content');
          xstyle(lens, 'width', lw, 'content');
          xstyle(lens, 'height', lh, 'content');

          xcss(lens, {top: lt - ltc, left: ll - llc});
          xcss(lensImg, {top: -lt, left: -ll});
          lensOutput(x, y, iw, ih);
        }
      }

      function loopZoom() {
        var x = lu;
        var y = lv;
        var x2 = llu;
        var y2 = llv;
        var sx = lsu;
        var sy = lsv;
        x += (u - x) / current.options.smoothLensMove;
        y += (v - y) / current.options.smoothLensMove;

        x2 += (u - x2) / current.options.smoothZoomMove;
        y2 += (v - y2) / current.options.smoothZoomMove;

        sx += (su - sx) / current.options.smoothScale;
        sy += (sv - sy) / current.options.smoothScale;

        cofx = sx / sw;
        cofy = sy / sh;

        lw = mw / cofx;
        lh = mh / cofy;
        lensShape();
        set_lens(x, y);

        xstyle(imgObj, 'width', sx, 'content');
        xstyle(imgObj, 'height', sy, 'content');

        xstyle(lens, 'width', lw, 'content');
        xstyle(lens, 'height', lh, 'content');

        xcss(lens, {top: lt - ltc, left: ll - llc});
        xcss(lensImg, {top: -lt, left: -ll});

        set_lens(x2, y2);
        lensOutput(x, y, sx, sy);

        lu = x;
        lv = y;
        llu = x2;
        llv = y2;
        lsu = sx;
        lsv = sy;

        if (flag) requestAnimFrame(loopZoom);
      }

      function set_lens(x, y) {

        if (current.options.rootOutput) {
          x -= sleft;
          y -= stop;
        } else {
          var moffset = xoffset(mObj);
          x -= moffset.left;
          y -= moffset.top;
        }

        ll = x - (lw / 2);
        lt = y - (lh / 2);

        if (current.options.position != 'lens' && current.options.lensCollision) {
          if (ll < 0) ll = 0;
          if (sw >= lw && ll > sw - lw) ll = sw - lw;
          if (sw < lw) ll = sw / 2 - lw / 2;
          if (lt < 0) lt = 0;
          if (sh >= lh && lt > sh - lh) lt = sh - lh;
          if (sh < lh) lt = sh / 2 - lh / 2;
        }
      }

      function xremove() {
        if (typeof source != "undefined") xremoveNode(source);
        if (typeof preview != "undefined") xremoveNode(preview);
        if (typeof caption_container != "undefined") xremoveNode(caption_container);
      }

      function prepare_zoom(x, y) {
        if (current.options.position == 'fullscreen') {
          sw = xwidth(window);
          sh = xheight(window);
        } else {
          sw = xwidth(mObj);
          sh = xheight(mObj);
        }

        xcss(loading, {top: sh / 2 - xheight(loading) / 2, left: sw / 2 - xwidth(loading) / 2});

        if (current.options.rootOutput || current.options.position == 'fullscreen') {
          moffset = xoffset(mObj);
        } else {
          moffset = xposition(mObj);
        }

        //Round
        moffset.top = Math.round(moffset.top);
        moffset.left = Math.round(moffset.left);

        switch(current.options.position) {
          case 'fullscreen':
            stop = spos().top;
            sleft = spos().left;
            mtop = 0;
            mleft = 0;
          break;
          case 'inside':
            stop = moffset.top;
            sleft = moffset.left;
            mtop = 0;
            mleft = 0;
          break;
          case 'top':
            stop = moffset.top;
            sleft = moffset.left;
            mtop = stop - mh;
            mleft = sleft;
          break;
          case 'left':
            stop = moffset.top;
            sleft = moffset.left;
            mtop = stop;
            mleft = sleft - mw;
          break;
          case 'bottom':
            stop = moffset.top;
            sleft = moffset.left;
            mtop = stop + sh;
            mleft = sleft;
          break;
          case 'right':
          default:
            stop = moffset.top;
            sleft = moffset.left;
            mtop = stop;
            mleft = sleft + sw;
        }

        //Correct source position
        stop -= xouterHeight(source) / 2;
        sleft -= xouterWidth(source) / 2;

        if (current.options.position.substr(0,1) == '#') xzoomID = xfind(current.options.position); else xzoomID = null;
        if (!xzoomID && current.options.position != 'inside' && current.options.position!= 'fullscreen') {

          if (!current.options.adaptive || !osw || !osh) {osw = sw; osh = sh;}
          if (current.options.zoomWidth == 'auto') mw = sw; else mw = current.options.zoomWidth; //sw/osw * current.options.zoomWidth;
          if (current.options.zoomHeight == 'auto') mh = sh; else mh = current.options.zoomHeight; //sw/osh * current.options.zoomHeight;

          //Add offset
          mtop += current.options.Yoffset;
          mleft += current.options.Xoffset;

          xcss(preview, {width: mw + 'px', height: mh + 'px', top: mtop, left: mleft});
          if (current.options.position != 'lens') xappendTo(parent, preview);
        } else if (current.options.position == 'inside' || current.options.position == 'fullscreen') {
          mw = sw;
          mh = sh;

          xcss(preview, {width: mw + 'px', height: mh + 'px'});
          source.appendChild(preview);
        } else {
          mw = xwidth(xzoomID);
          mh = xheight(xzoomID);

          if (current.options.rootOutput) {
            mtop = xoffset(xzoomID).top;
            mleft = xoffset(xzoomID).left;

            xappendTo(parent, preview);
          } else {
            mtop = xposition(xzoomID).top;
            mleft = xposition(xzoomID).left;

            xappendTo(xparent(xzoomID), preview);
          }

          mtop += (xouterHeight(xzoomID) - mh - xouterHeight(preview)) / 2;
          mleft += (xouterWidth(xzoomID) - mw - xouterWidth(preview)) / 2;
          xcss(preview, {width: mw + 'px', height: mh + 'px', top: mtop, left: mleft});
        }

        if (current.options.title && title != '') {
          if (current.options.position == 'inside' || current.options.position == 'lens' || current.options.position == 'fullscreen') {
            ctop = mtop;
            cleft = mleft;
            source.appendChild(caption_container);
          } else {
            ctop = mtop + (xouterHeight(preview)-mh)/2;
            cleft = mleft + (xouterWidth(preview)-mw)/2;
            xappendTo(parent, caption_container);
          }
          xcss(caption_container, {width: mw + 'px', height: mh + 'px', top: ctop, left: cleft});
        }

        xcss(source, {width: sw + 'px', height: sh + 'px', top: stop, left: sleft});
        xcss(tint, {width: sw + 'px', height: sh + 'px'});
        if (current.options.tint && (current.options.position != 'inside' && current.options.position != 'fullscreen'))
          xstyle(tint, 'background-color', current.options.tint)
        else if (ie) {
          xcss(tint, {'background-image': 'url('+xattr(mObj, 'src')+')', 'background-color': '#fff'});
        }

        //Image object
        img = new Image();

        var timestamp = '';
        if (aie) timestamp = '?r='+(new Date()).getTime();
        img.src = xattr(mObj, 'xoriginal')+timestamp;

        imgObj = img;
        xstyle(imgObj, 'position', 'absolute');
        //debug
        //imgObj.css('opacity', '0.5');

        img = new Image();
        img.src = xattr(mObj, 'src');

        lensImg = img;
        xstyle(lensImg, 'position', 'absolute');
        xstyle(lensImg, 'width', sw, 'content');

        //Append image
        switch (current.options.position) {
          case 'fullscreen':
          case 'inside':
            preview.appendChild(imgObj);
          break;
          case 'lens':
            lens.appendChild(imgObj);
            if (current.options.bg) xcss(imgObj, {display: 'none'});
          break;
          default:
            preview.appendChild(imgObj);
            lens.appendChild(lensImg);
        }
      }

      this.openzoom = function (event) {
          // Skip when a previous overlay is still live for this instance
          // (its mouseleave may have been swallowed by a loop DOM move).
          if (typeof source != 'undefined' && xparent(source)) return;

          mx = event.pageX; my = event.pageY;

          if (current.options.adaptive) current.adaptive();
          scale = current.options.defaultScale; flag = false;

          //Source container
          source = document.createElement('div');
          if (current.options.sourceClass != '') xaddClass(source, current.options.sourceClass);
          xstyle(source, 'position', 'absolute');

          //Loading container
          loading = document.createElement('div');
          if (current.options.loadingClass != '') xaddClass(loading, current.options.loadingClass);
          xstyle(loading, 'position', 'absolute');

          tint = document.createElement('div');
          tint.setAttribute('style', 'position: absolute; top: 0; left: 0;');
          tint.setAttribute('class', 'zoom-tint');

          source.appendChild(loading);

          //Preview container
          preview = document.createElement('div');
          if (current.options.zoomClass != '' && current.options.position != 'fullscreen') xaddClass(preview, current.options.zoomClass);
          xcss(preview, {position: 'absolute', overflow: 'hidden', opacity: 1});

          //Caption
          if (current.options.title && title != '') {
            caption_container = document.createElement('div');
            caption = document.createElement('div');
            xcss(caption_container, {position: 'absolute', opacity: 1});
            if (current.options.titleClass) xaddClass(caption, current.options.titleClass);
            caption.innerHTML = '<span>'+title+'</span>';
            caption_container.appendChild(caption);
            if (current.options.fadeIn) xcss(caption_container, {opacity:0});
          }

          //Lens object
          lens = document.createElement('div');
          if (current.options.lensClass != '') xaddClass(lens, current.options.lensClass);
          xcss(lens, {position: 'absolute', overflow: 'hidden'});

          //Lens tint
          if (current.options.lens) {
            lenstint = document.createElement('div');
            xcss(lenstint, {position: 'absolute', background: current.options.lens, opacity: current.options.lensOpacity, width: '100%', height: '100%', top: 0, left: 0, 'z-index': 9999});
            lens.appendChild(lenstint);
          }

          prepare_zoom(mx, my);

          if (current.options.position != 'inside' && current.options.position != 'fullscreen') {
            if (current.options.tint || ie) source.appendChild(tint);

            if (current.options.fadeIn) {
              xcss(tint, {opacity:0});
              xcss(lens, {opacity:0});
              xcss(preview, {opacity:0});
            }
            xappendTo(parent, source);
          } else {
            if (current.options.fadeIn) xcss(preview, {opacity:0});
            xappendTo(parent, source);
          }

          //Add event on mouse move
          current.eventmove(source);

          //On mouse leave delete containers
          current.eventleave(source);

          //Correct preview
          switch(current.options.position) {
            case 'inside':
              mtop -= (xouterHeight(preview) - xheight(preview)) / 2;
              mleft -= (xouterWidth(preview) - xwidth(preview)) / 2;
            break;
            case 'top':
              mtop -= xouterHeight(preview) - xheight(preview);
              mleft -= (xouterWidth(preview) - xwidth(preview)) / 2;
            break;
            case 'left':
              mtop -= (xouterHeight(preview)  - xheight(preview)) / 2;
              mleft -= xouterWidth(preview) - xwidth(preview);
            break;
            case 'bottom':
              mleft -= (xouterWidth(preview) - xwidth(preview)) / 2;
            break;
            case 'right':
              mtop -= (xouterHeight(preview) - xheight(preview)) / 2;
          }

          xcss(preview, {top: mtop, left: mleft});

          //We must be sure that image has been loaded
          xon(imgObj, 'load', function(e) {
            xremoveNode(loading);

            if (!current.options.openOnSmall && (xwidth(imgObj) < mw || xheight(imgObj) < mh)) {
              current.closezoom();
              e.preventDefault();
              e.stopPropagation();
              return false;
            }

            //Scroll functionality
            if (current.options.scroll) current.eventscroll(source);

            if (current.options.position != 'inside' && current.options.position != 'fullscreen') {
              //Append lens to source container
              source.appendChild(lens);
              if (current.options.fadeIn) {
                xfadeTo(tint, 300, current.options.tintOpacity);
                xfadeTo(lens, 300, 1);
                xfadeTo(preview, 300,1);
              } else {
                xcss(tint, {opacity: current.options.tintOpacity});
                xcss(lens, {opacity: 1});
                xcss(preview, {opacity: 1});
              }
            } else {
              if (current.options.fadeIn) {
                xfadeTo(preview, 300,1);
              } else {
                xcss(preview, {opacity: 1});
              }
            }

            if (current.options.title && title != '') {
              if (current.options.fadeIn) xfadeTo(caption_container, 300,1); else xcss(caption_container, {opacity: 1});
            }

            imgObjwidth = xwidth(imgObj);
            imgObjheight = xheight(imgObj);

            if (current.options.adaptive) {
            //Images corrections for adaptive
              if (sw<osw || sh<osh) {
                xstyle(lensImg, 'width', sw, 'content');
                xstyle(lensImg, 'height', sh, 'content');

                imgObjwidth = sw/osw * imgObjwidth;
                imgObjheight = sh/osh * imgObjheight;

                xstyle(imgObj, 'width', imgObjwidth, 'content');
                xstyle(imgObj, 'height', imgObjheight, 'content');
              }
            }

            //Calculate lens size
            lsu = su = imgObjwidth;
            lsv = sv = imgObjheight;
            iwh = imgObjwidth / imgObjheight;
            c1 = imgObjwidth / mw;
            c2 = imgObjheight / mh;

            //outerHeight and outerWidth work wrong sometimes, especially when we use init() function
            //ltc = lens.outerHeight() / 2;
            //llc = lens.outerWidth() / 2;
            //Issue #2 Test .css() function that can return NaN and break lens object position
            var t, o = ['padding-','border-'];
            ltc = llc = 0;
            for(var i = 0; i<o.length;i++) {
              t = parseFloat(xcssGet(lens, o[i]+'top-width'));
              ltc += t !== t ? 0 : t;
              t = parseFloat(xcssGet(lens, o[i]+'bottom-width'));
              ltc += t !== t ? 0 : t;
              t = parseFloat(xcssGet(lens, o[i]+'left-width'));
              llc += t !== t ? 0 : t;
              t = parseFloat(xcssGet(lens, o[i]+'right-width'));
              llc += t !== t ? 0 : t;
            }
            ltc /= 2;
            llc /= 2;
            //ltc = (parseFloat(lens.css('padding-top-width')) + parseFloat(lens.css('padding-bottom-width')) + parseFloat(lens.css('border-top-width')) + parseFloat(lens.css('border-bottom-width'))) / 2;
            //llc = (parseFloat(lens.css('padding-left-width')) + parseFloat(lens.css('padding-right-width')) + parseFloat(lens.css('border-left-width')) + parseFloat(lens.css('border-right-width'))) / 2;
            //ltc = (pb(lens, 'padding', 1) + pb(lens, 'border', 1)) / 2;
            //llc = (pb(lens, 'padding', 0) + pb(lens, 'border', 0)) / 2;
            llu = lu = u = mx;
            llv = lv = v = my;
            xscale(mx, my);

            if (current.options.smooth) {flag = true; requestAnimFrame(loopZoom);}

            current.eventclick(source);
          });
      }

      /*function pb(obj, name, dir) {
        if (dir) {
          return parseFloat(obj.css(name + '-top')) + parseFloat(obj.css(name + '-bottom'));
        } else {
          return parseFloat(obj.css(name + '-left')) + parseFloat(obj.css(name + '-right'));
        }
      }*/

      this.movezoom = function(event) {
        mx = event.pageX;
        my = event.pageY;
        // A native event's pageX/pageY can't be changed, so the reversed
        // position goes in these (jQuery's event object took the change).
        var pageX = event.pageX, pageY = event.pageY;
        if (ie) {
          iex = mx;
          iey = my;
        }

        if (current.options.rootOutput) {
          var x = mx - sleft;
          var y = my - stop;
        } else {
          var moffset = xoffset(mObj);
          var x = mx - moffset.left;
          var y = my - moffset.top;
        }

        if (reverse) {
          pageX -= (x - sw / 2) * 2;
          pageY -= (y - sh / 2) * 2;
        }

        // $(source).trigger('mouseleave') ran the mouseleave handlers of the
        // overlay and of its ancestors; a bubbling mouseleave does the same.
        if (x < 0 || x  > sw || y < 0 || y > sh) source.dispatchEvent(new MouseEvent('mouseleave', {bubbles: true}));
        if (current.options.smooth) {
          u = pageX;
          v = pageY;
        } else {
          // Calculate zoom image position.
          lensShape();
          console.log(pageX);
          set_lens(pageX , pageY );
          xcss(lens, {top: lt - ltc, left: ll - llc});
          xcss(lensImg, {top: -lt, left: -ll});
          lensOutput(pageX , pageY, 0, 0);
        }
      }

      this.eventdefault = function() {
        current.eventopen = function(element) {
          element.addEventListener('mouseenter', current.openzoom);
        }

        current.eventleave = function(element) {
          // pointerleave backs up mouseleave, which a loop DOM move can swallow.
          xon(element, 'mouseleave', current.closezoom);
          xon(element, 'pointerleave', current.closezoom);
        }

        current.eventmove = function(element) {
          xon(element, 'mousemove', current.movezoom);
        }

        current.eventscroll = function(element) {
          xon(element, 'mousewheel', current.xscroll);
          xon(element, 'DOMMouseScroll', current.xscroll);
        }

        current.eventclick = function(element) {
          xon(element, 'click', function(event) {
            // $(img).trigger('click') ran the click handlers, then the
            // native click (the image is not a link, so nothing navigates).
            mObj.click();
          });
        }
      }

      this.eventunbind = function() {
        mObj.removeEventListener('mouseenter', current.openzoom);
        current.eventopen = function(element) {}
        current.eventleave = function(element) {}
        current.eventmove = function(element) {}
        current.eventscroll = function(element) {}
        current.eventclick = function(element) {}
      }

      this.init = function (options) {
        //Default options
        current.options = xextend({}, wcgs_xzoom.defaults, options);

        if (current.options.rootOutput) {
          parent = document.body;
        } else {
          parent = xparent(mObj);
        }

        oposition = current.options.position; //ocof,

        reverse = current.options.lensReverse && current.options.position == 'inside';

        //Limits
        if (current.options.smoothZoomMove < 1) current.options.smoothZoomMove = 1;
        if (current.options.smoothLensMove < 1) current.options.smoothLensMove = 1;
        if (current.options.smoothScale < 1) current.options.smoothScale = 1;

        //smoothNormal = current.options.smoothZoomMove && current.options.smoothLensMove && current.options.smoothScale;

        //Adaptive
        if (current.options.adaptive) {
          // The resize handler stays bound after destroy(), as it always has.
          if (document.readyState === "complete") {
            osw = xwidth(mObj);
            osh = xheight(mObj);

            current.adaptive();
            window.addEventListener('resize', current.adaptive);
          } else {
            window.addEventListener('load', function () {
              osw = xwidth(mObj);
              osh = xheight(mObj);

              current.adaptive();
              window.addEventListener('resize', current.adaptive);
            });
          }

        }
        current.eventdefault();
        current.eventopen(mObj);
      }

      this.destroy = function() {
        current.eventunbind();
      }

      this.closezoom = function() {
        flag = false;
        if (current.options.fadeOut) {
          if (current.options.title && title != '') xfadeOut(caption_container, 299);
          if (current.options.position != 'inside' || current.options.position != 'fullscreen') {
            xfadeOut(preview, 299);
            xfadeOut(source, 300, function(){xremove()});
          } else {
            xfadeOut(source, 300, function(){xremove()});
          }
        } else {
          xremove();
        }
      }

      this.gallery = function() {
        var g = new Array();
        var i,j = 0;
        for (i = cindex; i<imageGallery.length; i++) {
          g[j] = imageGallery[i];j++;
        }
        for (i = 0; i<cindex; i++) {
          g[j] = imageGallery[i];j++;
        }

        return {index: cindex, ogallery: imageGallery, cgallery: g};
      }

      function get_title(element) {
        var otitle = xattr(element, 'title');
        var xotitle = xattr(element, 'xtitle');
        if (xotitle) {
          return xotitle;
        } else if (otitle) {
          return otitle
        } else {
          return '';
        }
      }

      this.xappend = function(Obj) {
        // A thumb element (the first element of a jQuery object also works).
        if (Obj && !Obj.nodeType && Obj[0]) Obj = Obj[0];
        var link = xparent(Obj);
        //Add original image to image gallery
        imageGallery[index] = link ? xattr(link, 'href') : undefined;
        if (link) link.wcgs_xindex = index;
        if (index == 0 && current.options.activeClass) {active = Obj; xaddClass(active, current.options.activeClass)}
        if (index == 0 && current.options.title) title = get_title(Obj);
        index++;

        function thumbchange(event) {
          xremove();
          event.preventDefault();
          if (current.options.activeClass) {
            xremoveClass(active, current.options.activeClass);
            active = Obj;
            xaddClass(active, current.options.activeClass);
          }
          cindex = this.wcgs_xindex;
          if (current.options.fadeTrans) {
            transImg = new Image();
            transImg.src = xattr(mObj, 'src');
            trans = transImg;
            xcss(trans, {position: 'absolute', top: xoffset(mObj).top, left: xoffset(mObj).left, width: xwidth(mObj), height: xheight(mObj)});
            document.body.appendChild(trans);
            xfadeOut(trans, 200, function() {xremoveNode(trans)});
          }
          var _xorig = xattr(link, 'href');
          var _prev = xattr(Obj, 'xpreview') || xattr(Obj, 'src');

          title = get_title(Obj);
          if (xattr(Obj, 'title')) xsetAttr(mObj, 'title',xattr(Obj, 'title'));

          //imgObj.attr('src',_xorig);
          xsetAttr(mObj, 'xoriginal',_xorig);
          mObj.removeAttribute('style');
          xsetAttr(mObj, 'src', _prev);
          if (current.options.adaptive) {
            osw = xwidth(mObj);
            osh = xheight(mObj);
          }
          //Prevent submit on click
          //return false;
        }

        if (link) {
          if (current.options.hover) {
            link.addEventListener('mouseenter', thumbchange);
          }
          link.addEventListener('click', thumbchange);
        }
      }

      this.init(opts);
    }

    /**
     * wcgs_xzoom( element, options ): xZoom on an image; it replaces the
     * jQuery plugin $( element ).wcgs_xzoom( options ).
     *
     * element is the main image, or an array-like of elements whose first is
     * the main image and the rest its thumbs (xappend). The instance is kept
     * on the image as element.wcgs_xzoom (it was .data('wcgs_xzoom')); an image
     * that has one keeps it. Fires a bubbling `xzoom_ready` event on the image.
     *
     * Returns the instance, or false when there is no element.
     */
    function wcgs_xzoom(element, options) {
      var elements, mainObj, x, i;

      if (!element) elements = [];
      else if (element.nodeType) elements = [element];
      else elements = element;

      for (i = 0; i < elements.length; i++) {
        if (i == 0) {
          //Main window element
          mainObj = elements[i];
          if (!mainObj) break;
          if (typeof(mainObj.wcgs_xzoom) !== 'undefined') continue;
          x = new xobject(mainObj, options);
        } else if (typeof(x) !== 'undefined') {
          //Thumbs
          x.xappend(elements[i]);
        }
      }
      if (!mainObj) return false;
      if (typeof(x) !== 'undefined') mainObj.wcgs_xzoom = x;

      //Fire event wcgs_xzoom init
      mainObj.dispatchEvent(new CustomEvent('xzoom_ready', {bubbles: true}));
      return mainObj.wcgs_xzoom;
    }

    wcgs_xzoom.defaults = {
      position: 'right', //top, left, right, bottom, inside, lens, fullscreen, #ID
      mposition: 'inside', //inside, fullscreen
      rootOutput: true,
      Xoffset: 0,
      Yoffset: 0,
      fadeIn: true,
      fadeTrans: true,
      fadeOut: false,
      smooth: true,
      smoothZoomMove: 3,
      smoothLensMove: 1,
      smoothScale: 6,
      defaultScale: 0, //from -1 to 1, that means -100% till 100% scale
      scroll: true,
      tint: false, //'#color'
      tintOpacity: 0.5,
      lens: false, //'#color'
      lensOpacity: 0.5,
      lensShape: 'box', //'box', 'circle'
      lensCollision: true,
      lensReverse: false,
      openOnSmall: true,
      zoomWidth: 'auto',
      zoomHeight: 'auto',
      sourceClass: 'wcgs_xzoom-source',
      loadingClass: 'wcgs_xzoom-loading',
      lensClass: 'wcgs_xzoom-lens',
      zoomClass: 'wcgs_xzoom-preview',
      activeClass: 'xactive',
      hover: false,
      adaptive: true,
      adaptiveReverse: false,
      title: false,
      titleClass: 'wcgs_xzoom-caption',
      bg: false //zoom image output as background
    };

    window.wcgs_xzoom = wcgs_xzoom;
  })();

// Tool Boxes shared navigation: on a phone, slide the bar so the open tool is in view
(function(){var a=document.querySelector('.tb-nav a[aria-current=page]'),b=a&&a.closest('.tb-in');if(b)b.scrollLeft=a.offsetLeft-b.offsetLeft-(b.clientWidth-a.offsetWidth)/2})();

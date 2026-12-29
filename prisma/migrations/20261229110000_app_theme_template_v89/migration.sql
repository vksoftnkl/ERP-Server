-- ═══════════════════════════════════════════════════════════════════════════════════
--  App theme template v89 — carried by the deploy
--
--  After 20261228120000_app_theme_template_v88 (v88). The text is share/theme/quotation-look-2026-12-28/v89/seed-template-v89.qss
--  (md5 7e329fc7d4ba0a35aecbf7066acd4000, 359661 bytes), built by build_v89.py in the same folder:
--  the STORED copy - no comments, one rule per line. Its commented source is at the END of
--  this file, as comment lines (git keeps it; the server never stores it).
--
--  v89 = v88 with the QDialog#QuotationEntry section replaced: the Quotation screen (menu 14) takes the Sales
--     Bill look. Its title, company line, audit line, status pill and quick buttons take the shared roles.
--  No new placeholder. Full look needs the desktop program with the new Quotation header; an older program
--     still works with it (the old header in the new colours).
--
--  The template is replaced ONLY when the server's current text is a version we shipped
--  (v1 … v88, by md5 — 168 known texts). A template a company changed on the App Themes screen
--  (menu 266) is LEFT ALONE, with a NOTICE. tpl_modified_on moves, so the clients' cached copy
--  and ETag refresh. It never raises (a theme must not fail a deploy, P3009). No sync calls.
--  On dev it is a no-op once v89 is published.
-- ═══════════════════════════════════════════════════════════════════════════════════

DO $mig$
DECLARE
    v_new   text := $qss_v89$QDialog{background-color:#F5F6FA;font-family:"Inter", "Noto Sans", "Segoe UI";font-size:13px;color:#1F2937}
QLabel[class="lblTitle"]{color:{{text}};font-size:20px;font-weight:700}
QLabel[class="lblSubTitle"]{color:{{text.muted}}}
QTabWidget{border:none}
QTabWidget::pane{border:none;border-top:1px solid {{border}};top:-1px;background:{{surface}}}
QTabBar::tab{background:{{surface.alt}};color:{{text.muted}};border:none;border-bottom:3px solid transparent;padding:6px 16px;margin-right:2px}
QTabBar::tab:selected{background:{{surface}};color:{{text}};font-weight:700;border-bottom:3px solid {{primary}}}
QTabBar::tab:!selected:hover{background:#E5E7EB}
QTableWidget QLineEdit{background:{{table.row}};border:none;padding:0px 0px;margin:0px;color:#222222}
QTableWidget QLineEdit:focus{background:{{table.row}};border:0px solid {{primary}};outline:none}
QTableWidget QSpinBox{background:{{table.row}};border:none;padding:0px;margin:0px;color:#222222}
QTableWidget QSpinBox:focus{background:{{table.row}};border:none;outline:none}
QLineEdit,QPlainTextEdit,QTextEdit,QSpinBox,QDoubleSpinBox,QDateEdit,QTimeEdit,QDateTimeEdit{background-color:{{surface}};color:{{text}};border:1px solid #D1D5DB;padding:5px 7px;selection-background-color:{{primary}};selection-color:{{on.primary}}}
QDateEdit:focus,QLineEdit:focus,QTextEdit:focus,QPlainTextEdit:focus,QComboBox:focus,QSpinBox:focus,QDoubleSpinBox:focus,QDateEdit:focus,QTimeEdit:focus,QDateTimeEdit:focus{border:1px solid {{primary}}}
QAbstractSpinBox{padding:4px 26px 3px 7px}
QAbstractSpinBox:disabled{background-color:{{surface.alt}};color:#9CA3AF;border:1px solid {{border}}}
QAbstractSpinBox::up-button,QAbstractSpinBox::down-button{subcontrol-origin:border;width:24px;border-left:1px solid {{border}};background-color:transparent}
QAbstractSpinBox::up-button{subcontrol-position:top right;border-bottom:1px solid {{border}}}
QAbstractSpinBox::down-button{subcontrol-position:bottom right}
QAbstractSpinBox::up-button:hover,QAbstractSpinBox::down-button:hover{background-color:{{primary.soft}}}
QAbstractSpinBox::up-button:pressed,QAbstractSpinBox::down-button:pressed{background-color:{{primary.pressed.bg}}}
QAbstractSpinBox::up-arrow{image:url(:/resources/assets/icons/up_arrow.svg);width:10px;height:10px}
QAbstractSpinBox::down-arrow{image:url(:/resources/assets/icons/down_arrow.svg);width:10px;height:10px}
QAbstractSpinBox::up-arrow:off,QAbstractSpinBox::down-arrow:off{image:none}
QDateTimeEdit[calendarPopup="true"]{padding-right:30px}
QDateTimeEdit::drop-down{subcontrol-origin:border;subcontrol-position:top right;width:28px;border-left:1px solid {{border}};background-color:transparent}
QDateTimeEdit::drop-down:hover{background-color:{{primary.soft}}}
QDateTimeEdit::down-arrow{image:url(:/resources/assets/icons/down_arrow.svg);width:12px;height:12px}
QCalendarWidget QWidget#qt_calendar_navigationbar{background-color:{{primary}}}
QCalendarWidget QToolButton{background-color:transparent;color:{{on.primary}};border:none;padding:4px 8px;font-weight:600}
QCalendarWidget QToolButton:hover{background-color:{{primary.hover}}}
QCalendarWidget QToolButton::menu-indicator{image:none}
QCalendarWidget QMenu{background-color:{{surface}};color:{{text}}}
QCalendarWidget QSpinBox{background-color:{{surface}};color:{{text}};border:1px solid {{border}};padding:2px 4px}
QCalendarWidget QAbstractItemView{background-color:{{surface}};color:{{text}};selection-background-color:{{primary}};selection-color:{{on.primary}};outline:0px}
QCalendarWidget QAbstractItemView:disabled{color:#9CA3AF}
QComboBox{background-color:{{surface}};color:{{text}};border:1px solid #D1D5DB;padding:5px 32px 5px 10px;selection-background-color:{{primary}};selection-color:{{on.primary}}}
QComboBox:focus{border:1px solid {{primary}}}
QComboBox:disabled{background-color:{{surface.alt}};color:#9CA3AF;border:1px solid {{border}}}
QComboBox::drop-down{subcontrol-origin:padding;subcontrol-position:top right;width:28px;border-left:1px solid {{border}};border-top-right-radius:8px;border-bottom-right-radius:8px;background-color:transparent}
QComboBox::down-arrow{image:url(:/resources/assets/icons/down_arrow.svg);width:12px;height:12px}
QComboBox QAbstractItemView{background-color:{{surface}};color:{{text}};outline:0px;selection-background-color:{{primary}};selection-color:{{on.primary}}}
QComboBox QAbstractItemView::item{min-height:40px}
QComboBox QAbstractItemView::item:hover{background-color:{{primary.soft}};color:{{primary}}}
QComboBox QAbstractItemView::item:selected{background-color:{{primary}};color:{{on.primary}}}
QPushButton{background-color:{{surface}};color:{{text}};border:1px solid #CBD2DA;border-radius:4px;padding:5px 14px}
QPushButton:hover,QPushButton:focus{background-color:{{primary.soft}};border-color:{{primary.soft.border}};color:{{primary}}}
QPushButton:pressed{background-color:{{primary.pressed.bg}};border-color:{{primary.pressed.border}};color:{{primary}}}
QPushButton:checked{background-color:{{primary}};border-color:{{primary}};color:{{on.primary}};font-weight:bold}
QPushButton:disabled{background-color:{{surface.alt}};border-color:{{border}};color:#9CA3AF}
QPushButton[nexRole="primary"],QPushButton#btnSave,QPushButton#btnPost,QPushButton#pBtnSave,QPushButton#pBSave,QPushButton#btnOk,QPushButton#btnPanelOk,QPushButton#btnBookSave,QPushButton#btnFilterApply,QPushButton#settingsSave,QPushButton#btnDeposit,QPushButton#btnReplace{background-color:{{primary}};border-color:{{primary}};color:{{on.primary}};font-weight:bold}
QPushButton[nexRole="primary"]:hover,QPushButton[nexRole="primary"]:focus,QPushButton#btnSave:hover,QPushButton#btnSave:focus,QPushButton#btnPost:hover,QPushButton#btnPost:focus,QPushButton#pBtnSave:hover,QPushButton#pBSave:hover,QPushButton#btnOk:hover,QPushButton#btnOk:focus,QPushButton#btnPanelOk:hover,QPushButton#btnPanelOk:focus,QPushButton#btnBookSave:hover,QPushButton#btnFilterApply:hover,QPushButton#btnFilterApply:focus,QPushButton#settingsSave:hover,QPushButton#btnDeposit:hover,QPushButton#btnReplace:hover{background-color:{{primary.hover}};border-color:{{primary.hover}};color:{{on.primary}}}
QPushButton[nexRole="primary"]:disabled,QPushButton#btnSave:disabled,QPushButton#btnPost:disabled,QPushButton#pBtnSave:disabled,QPushButton#pBSave:disabled,QPushButton#btnOk:disabled,QPushButton#btnPanelOk:disabled,QPushButton#btnBookSave:disabled,QPushButton#btnFilterApply:disabled,QPushButton#settingsSave:disabled,QPushButton#btnDeposit:disabled,QPushButton#btnReplace:disabled{background-color:{{primary.pressed.border}};border-color:{{primary.pressed.border}};color:{{on.primary}}}
QPushButton[nexRole="danger"],QPushButton#btnDelete,QPushButton#btnDeleteDraft,QPushButton#btnDeleteRow,QPushButton#btnDeleteColumn,QPushButton#pBtnDeleteColumn,QPushButton#btnCancelVoucher,QPushButton#btnCancelBill,QPushButton#btnCancelDoc,QPushButton#btnUnmap,QPushButton#btnBounce,QPushButton#btnReturned{color:{{danger}};border-color:{{danger}}}
QPushButton[nexRole="danger"]:hover,QPushButton[nexRole="danger"]:focus,QPushButton#btnDelete:hover,QPushButton#btnDelete:focus,QPushButton#btnDeleteDraft:hover,QPushButton#btnDeleteDraft:focus,QPushButton#btnDeleteRow:hover,QPushButton#btnDeleteColumn:hover,QPushButton#pBtnDeleteColumn:hover,QPushButton#btnCancelVoucher:hover,QPushButton#btnCancelVoucher:focus,QPushButton#btnCancelBill:hover,QPushButton#btnCancelBill:focus,QPushButton#btnCancelDoc:hover,QPushButton#btnCancelDoc:focus,QPushButton#btnUnmap:hover,QPushButton#btnUnmap:focus,QPushButton#btnBounce:hover,QPushButton#btnBounce:focus,QPushButton#btnReturned:hover,QPushButton#btnReturned:focus{background-color:{{danger.bg}};border-color:{{danger}};color:{{danger}}}
QPushButton[nexRole="danger"]:disabled,QPushButton#btnDelete:disabled,QPushButton#btnDeleteDraft:disabled,QPushButton#btnDeleteRow:disabled,QPushButton#btnDeleteColumn:disabled,QPushButton#pBtnDeleteColumn:disabled,QPushButton#btnCancelVoucher:disabled,QPushButton#btnCancelBill:disabled,QPushButton#btnCancelDoc:disabled,QPushButton#btnUnmap:disabled,QPushButton#btnBounce:disabled,QPushButton#btnReturned:disabled{background-color:{{surface.alt}};border-color:{{border}};color:#9CA3AF}
QDialog#ReceivedCheques QPushButton#btnClear:enabled,QDialog#IssuedCheques QPushButton#btnPresented:enabled{color:{{success}};border-color:{{success}}}
QDialog#ReceivedCheques QPushButton#btnClear:hover:enabled,QDialog#IssuedCheques QPushButton#btnPresented:hover:enabled{background-color:{{success.bg}}}
QPushButton[class="action"]{background-color:{{surface}};color:{{text}};padding:7px 16px}
QTableView{background-color:{{table.row}};alternate-background-color:{{table.row.alt}};gridline-color:#DCDFE4;border:1px solid #CBD0D7;color:{{text}};selection-background-color:{{table.selected}};selection-color:{{table.selected.fg}};outline:0}
QTableView::item{padding:0px 6px;border:none}
QTableView::item:selected{background-color:{{table.selected}};color:{{table.selected.fg}}}
QHeaderView{background-color:{{table.row}}}
QHeaderView::section:horizontal{background-color:{{table.header.bg}};color:{{table.header.fg}};font-weight:bold;padding:4px 6px;border:1px solid #CBD0D7;border-left:none;border-top:none}
QHeaderView::section:vertical{width:40px}
NexTable,NexApiTableView{qproperty-emptyAreaColor:#E1E4E8}
NexTable QHeaderView,NexApiTableView QHeaderView{background-color:#E1E4E8}
QTableCornerButton::section{background-color:{{table.header.bg}};color:{{table.header.fg}};font-weight:bold;border:1px solid #CBD0D7;border-left:none;border-top:none}
QScrollBar:vertical{background:{{surface}};width:10px;margin:0px;border:none}
QScrollBar::handle:vertical{background:#d1d5db;border-radius:5px;min-height:30px}
QScrollBar::handle:vertical:hover{background:#9ca3af}
QScrollBar::add-line:vertical,QScrollBar::sub-line:vertical{height:0px}
QScrollBar:horizontal{background:{{surface}};height:10px;margin:0px;border:none}
QScrollBar::handle:horizontal{background:#d1d5db;border-radius:5px;min-width:30px}
QScrollBar::handle:horizontal:hover{background:#9ca3af}
QScrollBar::add-line:horizontal,QScrollBar::sub-line:horizontal{width:0px}
QToolButton[nexRole="masterActionButton"]{qproperty-toolButtonStyle:ToolButtonTextBesideIcon;qproperty-iconSize:18px 18px;min-width:0px;padding:6px 12px;background-color:{{surface}};color:#1F2937;border:1px solid {{border}};border-radius:8px;font-size:12px;font-weight:600}
QToolButton[nexRole="masterActionButton"]:hover{background-color:{{primary.softer}};border:1px solid {{primary.soft.border}};color:{{primary}}}
QToolButton[nexRole="masterActionButton"]:pressed{background-color:{{primary.pressed.bg}};border:1px solid {{primary.pressed.border}}}
QToolButton[nexRole="masterActionButton"]:disabled{background-color:#F5F5F5;color:#9CA3AF;border:1px solid {{border}}}
QToolButton[nexRole="masterActionButton"][nexAction="filter"]{background-color:#F5F0FF;color:#7C3AED;border:1px solid #DDD0FF}
QToolButton[nexRole="masterActionButton"][nexAction="filter"]:hover{background-color:#EDE4FF;border:1px solid #C4B5FD;color:#6D28D9}
QToolButton[nexRole="masterActionButton"][nexAction="filter"]:pressed{background-color:#DDD6FE;border:1px solid #A78BFA;color:#5B21B6}
QToolButton[nexRole="masterActionButton"][nexAction="add"]{background-color:#ECFDF3;color:#15803D;border:1px solid #BBF7D0}
QToolButton[nexRole="masterActionButton"][nexAction="add"]:hover{background-color:#DCFCE7;border:1px solid #86EFAC;color:#166534}
QToolButton[nexRole="masterActionButton"][nexAction="add"]:pressed{background-color:#BBF7D0;border:1px solid #4ADE80;color:#14532D}
QToolButton[nexRole="masterActionButton"][nexAction="edit"]{background-color:#EFF6FF;color:#2563EB;border:1px solid #BFDBFE}
QToolButton[nexRole="masterActionButton"][nexAction="edit"]:hover{background-color:#DBEAFE;border:1px solid #93C5FD;color:#1D4ED8}
QToolButton[nexRole="masterActionButton"][nexAction="edit"]:pressed{background-color:#BFDBFE;border:1px solid #60A5FA;color:#1E40AF}
QToolButton[nexRole="masterActionButton"][nexAction="delete"]{background-color:#FEF2F2;color:#DC2626;border:1px solid #FECACA}
QToolButton[nexRole="masterActionButton"][nexAction="delete"]:hover{background-color:#FEE2E2;border:1px solid #FCA5A5;color:#B91C1C}
QToolButton[nexRole="masterActionButton"][nexAction="delete"]:pressed{background-color:#FECACA;border:1px solid #F87171;color:#991B1B}
QToolButton[nexRole="masterActionButton"][nexAction="refresh"]{background-color:#F8FAFC;color:#475569;border:1px solid #CBD5E1}
QToolButton[nexRole="masterActionButton"][nexAction="refresh"]:hover{background-color:#F1F5F9;border:1px solid #94A3B8;color:#334155}
QToolButton[nexRole="masterActionButton"][nexAction="refresh"]:pressed{background-color:#E2E8F0;border:1px solid #64748B;color:#1E293B}
QToolButton[nexRole="masterActionButton"][nexAction="import"]{background-color:#EEF2FF;color:#4F46E5;border:1px solid #C7D2FE}
QToolButton[nexRole="masterActionButton"][nexAction="import"]:hover{background-color:#E0E7FF;border:1px solid #A5B4FC;color:#4338CA}
QToolButton[nexRole="masterActionButton"][nexAction="import"]:pressed{background-color:#C7D2FE;border:1px solid #818CF8;color:#3730A3}
QToolButton[nexRole="masterActionButton"][nexAction="export"]{background-color:#F0FDF4;color:#15803D;border:1px solid #BBF7D0}
QToolButton[nexRole="masterActionButton"][nexAction="export"]:hover{background-color:#DCFCE7;border:1px solid #86EFAC;color:#166534}
QToolButton[nexRole="masterActionButton"][nexAction="export"]:pressed{background-color:#BBF7D0;border:1px solid #4ADE80;color:#14532D}
QToolButton[nexRole="masterActionButton"][nexAction="print"]{background-color:#F8FAFC;color:#334155;border:1px solid #CBD5E1}
QToolButton[nexRole="masterActionButton"][nexAction="print"]:hover{background-color:#E2E8F0;border:1px solid #94A3B8;color:#1E293B}
QToolButton[nexRole="masterActionButton"][nexAction="print"]:pressed{background-color:#CBD5E1;border:1px solid #64748B;color:#0F172A}
QToolButton[nexRole="masterActionButton"][nexAction="history"]{background-color:#F0FDFA;color:#0F766E;border:1px solid #99F6E4}
QToolButton[nexRole="masterActionButton"][nexAction="history"]:hover{background-color:#CCFBF1;border:1px solid #5EEAD4;color:#0F766E}
QToolButton[nexRole="masterActionButton"][nexAction="history"]:pressed{background-color:#99F6E4;border:1px solid #2DD4BF;color:#115E59}
QToolButton[nexRole="masterActionButton"][nexAction="sms"]{background-color:#EFF6FF;color:#2563EB;border:1px solid #BFDBFE}
QToolButton[nexRole="masterActionButton"][nexAction="sms"]:hover{background-color:#DBEAFE;border:1px solid #93C5FD;color:#1D4ED8}
QToolButton[nexRole="masterActionButton"][nexAction="sms"]:pressed{background-color:#BFDBFE;border:1px solid #60A5FA;color:#1E40AF}
QToolButton[nexRole="masterActionButton"][nexAction="whatsapp"]{background-color:#F0FDF4;color:#16A34A;border:1px solid #BBF7D0}
QToolButton[nexRole="masterActionButton"][nexAction="whatsapp"]:hover{background-color:#DCFCE7;border:1px solid #86EFAC;color:#15803D}
QToolButton[nexRole="masterActionButton"][nexAction="whatsapp"]:pressed{background-color:#BBF7D0;border:1px solid #4ADE80;color:#166534}
MenuWindow{qproperty-menuIconTint:{{primary}}}
MenuWindow QToolBar{background-color:{{surface}};border:none;border-bottom:1px solid {{border}};padding:0;spacing:0}
MenuWindow QMenuBar{background-color:{{surface}};border:none;border-bottom:1px solid {{border}}}
MenuWindow QMenuBar::item{background:transparent;color:{{text}};padding:0 14px}
MenuWindow QMenuBar::item:selected,MenuWindow QMenuBar::item:pressed{background-color:{{primary.soft}};color:{{primary}}}
MenuWindow QToolButton[class="menuButton"]{background:transparent;color:{{text}};border:none;border-bottom:3px solid transparent;padding:6px 14px 4px 14px;font-size:13px;font-weight:600;min-width:64px}
MenuWindow QToolButton[class="menuButton"]:hover{background-color:{{primary.softer}};color:{{primary}};border-bottom:3px solid {{primary.soft.border}}}
MenuWindow QToolButton[class="menuButton"]:pressed,MenuWindow QToolButton[class="menuButton"][popupMode="1"]:pressed{background-color:{{primary.soft}};color:{{primary}};border-bottom:3px solid {{primary}}}
MenuWindow QToolButton[class="menuButton"]::menu-indicator{image:none;width:0;height:0}
MenuWindow QMenu{background-color:{{surface}};color:{{text}};border:1px solid {{border}};border-radius:8px;padding:6px;font-size:13px}
MenuWindow QMenu::item{padding:8px 32px 8px 12px;background:transparent;color:{{text}};border-radius:6px}
MenuWindow QMenu::item:selected{background-color:{{primary.soft}};color:{{primary}}}
MenuWindow QMenu::item:disabled{color:{{text.muted}}}
MenuWindow QMenu::separator{height:1px;background:{{border}};margin:5px 8px}
MenuWindow QMenu::right-arrow{width:8px;height:8px;right:10px;image:url(:/resources/assets/icons/quick/chevron_right.svg)}
MenuWindow QFrame#frameBrand{background-color:transparent;border:none}
MenuWindow QLabel#lblLogoBox{background-color:{{primary}};color:{{on.primary}};border-radius:8px;font-size:20px;font-weight:800}
MenuWindow QLabel#lblAppName{color:{{text}};font-size:23px;font-weight:800}
MenuWindow QLabel#lblSubTitle{color:{{text.muted}}}
MenuWindow QFrame#frameRightSelectors{background-color:{{surface}};border:1px solid {{border}};border-radius:10px}
MenuWindow QFrame[class="selectorCard"]{background:transparent;border:none;border-radius:0}
MenuWindow QFrame#frameSelectorBranch,MenuWindow QFrame#frameSelectorYear{border-left:1px solid {{border}}}
MenuWindow QLabel[class="selectorLabel"]{color:{{text.muted}};font-size:10px;font-weight:700;padding-left:6px}
MenuWindow QFrame[class="selectorCard"] QComboBox{border:none;background:transparent;color:{{text}};font-weight:600;padding:0 4px}
MenuWindow QFrame[class="selectorCard"] QComboBox::drop-down{border:none;background:transparent}
MenuWindow QFrame#userBox{background:transparent;border:0px}
MenuWindow QLabel#userName{color:{{text}};font-size:13px;font-weight:800}
MenuWindow{qproperty-userChevronTint:{{text}}}
MenuWindow QFrame#userBox{background:{{surface}};border:1px solid {{border}};border-radius:20px}
MenuWindow QFrame#userBox:hover{background:{{surface.alt}}}
MenuWindow QFrame#userBox:focus{border-color:{{primary}}}
MenuWindow QFrame#userBox[nexTone="open"]{background:{{surface.alt}};border-color:#D4A838}
MenuWindow QLabel#userAvatar{background:#D4A838;color:#4D1408;border-radius:16px;font-size:12px;font-weight:800}
MenuWindow QLabel#userName{color:{{text}};background:transparent;font-size:13px;font-weight:700}
MenuWindow QLabel#userChevron{background:transparent}
UserMenuPanel{background:transparent;qproperty-iconTint:{{text.muted}};qproperty-logoutTint:{{primary}}}
UserMenuPanel QFrame#userMenuCard{background:{{surface}};border:1px solid {{border}};border-radius:12px}
UserMenuPanel QFrame#userMenuIdentity{background:transparent;border:none}
UserMenuPanel QLabel#userMenuAvatar{background:{{primary}};color:{{on.primary}};border-radius:22px;font-size:16px;font-weight:800}
UserMenuPanel QLabel#userMenuName{color:{{text}};background:transparent;font-size:15px;font-weight:700}
UserMenuPanel QLabel#userMenuMeta{color:{{text.muted}};background:transparent;font-size:12px}
UserMenuPanel QLabel#userMenuLastLogin{color:{{text.muted}};background:transparent;font-size:12px;padding-top:12px}
UserMenuPanel QFrame[nexRole="userMenuSection"]{background:transparent;border:none;border-top:1px solid {{border}}}
UserMenuPanel QPushButton[nexRole="userMenuItem"]{background:transparent;border:none;border-radius:8px;padding:0;min-height:38px;outline:none}
UserMenuPanel QPushButton[nexRole="userMenuItem"]:hover,UserMenuPanel QPushButton[nexRole="userMenuItem"]:focus{background:{{surface.alt}};border:none}
UserMenuPanel QPushButton#userMenuLogout:hover,UserMenuPanel QPushButton#userMenuLogout:focus{background:{{primary.softer}}}
UserMenuPanel QLabel#userMenuItemIcon{background:transparent}
UserMenuPanel QLabel#userMenuItemText{color:{{text}};background:transparent;font-size:13px}
UserMenuPanel QLabel#userMenuItemText:disabled{color:{{text.muted}}}
UserMenuPanel QPushButton#userMenuLogout QLabel#userMenuItemText{color:{{primary}};font-weight:700}
UserMenuPanel QLabel#userMenuKey{color:{{text.muted}};background:{{surface}};border:1px solid {{border}};border-bottom:2px solid {{border}};border-radius:5px;padding:0 6px;min-width:10px;font-size:12px;font-weight:700}
UserMenuPanel QFrame#userMenuFooter{background:{{surface.alt}};border:none;border-top:1px solid {{border}};border-bottom-left-radius:12px;border-bottom-right-radius:12px}
UserMenuPanel QFrame#userMenuFooter QLabel{color:{{text.muted}};background:transparent;font-size:12px}
QDialog#UserProfileDialog,QDialog#ChangePasswordDialog{background:{{surface}}}
QDialog#UserProfileDialog QLabel#accountTitle,QDialog#ChangePasswordDialog QLabel#accountTitle{color:{{text}};font-size:16px;font-weight:bold;padding-bottom:2px}
QDialog#UserProfileDialog QLabel#accountAvatar{background:{{primary}};color:{{on.primary}};border-radius:24px;font-size:16px;font-weight:800}
QDialog#UserProfileDialog QLabel#accountName{color:{{text}};font-size:15px;font-weight:700}
QDialog#UserProfileDialog QLabel#accountMeta{color:{{text.muted}};font-size:12px}
QDialog#UserProfileDialog QLabel#accountNote{color:{{text.muted}};font-style:italic}
QDialog#UserProfileDialog QFrame#accountIdentity{background:transparent;border:none;border-bottom:1px solid {{border}}}
QDialog#UserProfileDialog QLabel[nexRole="accountTerm"]{color:{{text.muted}};font-size:12px}
QDialog#UserProfileDialog QLabel[nexRole="accountValue"]{color:{{text}};font-weight:600}
QDialog#UserProfileDialog QLabel[nexRole="accountHint"],QDialog#ChangePasswordDialog QLabel[nexRole="accountHint"]{color:{{text.muted}};font-size:12px}
QDialog#ChangePasswordDialog QLabel[nexRole="accountLabel"]{color:{{text}};font-weight:600}
QDialog#ChangePasswordDialog QLabel[nexRole="accountError"]{color:{{danger}};font-size:12px}
MenuWindow QFrame#footerFrame{background:{{surface}};border-top:1px solid {{border}}}
MenuWindow QLabel[class="footerText"]{color:{{text}};font-size:13px;font-weight:600}
MenuWindow QLabel[class="footerValue"]{color:{{primary}};font-size:13px;font-weight:700}
MenuWindow QLabel[class="footerSeparator"]{color:#CBD5E1;font-size:20px;font-weight:300}
MenuWindow QLabel#footerStatus{color:{{text}};background:transparent;border:0px;padding:0px;font-size:14px;font-weight:700}
MenuWindow QLabel#footerDot{color:#16A34A;font-size:18px;font-weight:900}
QDialog#ReceiptEntry,QWidget QDialog#ReceiptEntry,QDialog#ReceiptEntry QDialog{background-color:#F4F5F7}
QDialog#ReceiptEntry QLabel#lblFormTitle{font-size:19px;font-weight:700;color:#111827}
QDialog#ReceiptEntry QLabel#lblSubtitle{font-size:11px;color:#6B7280}
QDialog#ReceiptEntry QLabel#lblStatusPill{font-size:11px;font-weight:700;letter-spacing:0.5px;padding:4px 12px;border-radius:10px;background-color:#FEF3C7;color:#92400E}
QDialog#ReceiptEntry QLabel#lblBillsHeading,QDialog#ReceiptEntry QLabel#lblTendersHeading{font-size:11px;font-weight:700;letter-spacing:0.6px;color:#7B1113}
QDialog#ReceiptEntry QLabel[caption="true"]{font-size:10px;font-weight:700;color:#6B7280;letter-spacing:0.4px}
QDialog#ReceiptEntry QFrame#framePartyDetail QLabel#lblPartyHeading{color:#1E40AF}
QDialog#ReceiptEntry QFrame#frameCheques QLabel#lblChequesHeading{color:#92400E}
QDialog#ReceiptEntry QFrame#framePartyDetail QLabel#lblPartyAddress,QDialog#ReceiptEntry QFrame#framePartyDetail QLabel#lblPartyMobile{color:#1E293B;font-weight:600}
QDialog#ReceiptEntry QFrame#frameHeader{background-color:#FFFFFF;border:1px solid #E5E7EB;border-radius:6px}
QDialog#ReceiptEntry QFrame#framePartyDetail{background-color:#F5F8FC;border:1px solid #C7D9EE;border-radius:6px}
QDialog#ReceiptEntry QFrame#frameLastReceipts{background-color:#FAFAFA;border:1px solid #E5E7EB;border-radius:6px}
QDialog#ReceiptEntry QFrame#frameCheques{background-color:#FFFBEB;border:1px solid #FCD34D;border-radius:6px}
QDialog#ReceiptEntry QFrame#frameUnusedLegacyBandStyle{background-color:#FCFCFD;border:1px solid #E5E7EB;border-radius:6px}
QDialog#ReceiptEntry QLabel#lblPartyHeading,QDialog#ReceiptEntry QLabel#lblPanelsHeading,QDialog#ReceiptEntry QLabel#lblChequesHeading{font-size:11px;font-weight:700;letter-spacing:0.6px;color:#7B1113}
QDialog#ReceiptEntry QLabel#capGroup,QDialog#ReceiptEntry QLabel#capTerms,QDialog#ReceiptEntry QLabel#capTds,QDialog#ReceiptEntry QLabel#capOutstanding,QDialog#ReceiptEntry QLabel#capOverdue,QDialog#ReceiptEntry QLabel#capCreditsHeld,QDialog#ReceiptEntry QLabel#capTotalBalance,QDialog#ReceiptEntry QLabel#capChequesOut,QDialog#ReceiptEntry QLabel#capAfterThis,QDialog#ReceiptEntry QLabel#capReceiptNo,QDialog#ReceiptEntry QLabel#capDate,QDialog#ReceiptEntry QLabel#capBeat,QDialog#ReceiptEntry QLabel#capSalesman,QDialog#ReceiptEntry QLabel#capTheirRef,QDialog#ReceiptEntry QLabel#capTheirRefDate,QDialog#ReceiptEntry QLabel#capOurRef,QDialog#ReceiptEntry QLabel#capNarration{font-size:9px;font-weight:700;letter-spacing:0.5px;color:#6B7280}
QDialog#ReceiptEntry QLabel#lblPartyGroup,QDialog#ReceiptEntry QLabel#lblPartyTerms,QDialog#ReceiptEntry QLabel#lblPartyTds{font-size:12px;color:#111827}
QDialog#ReceiptEntry QLabel#lblPartyOutstanding,QDialog#ReceiptEntry QLabel#lblPartyOverdue,QDialog#ReceiptEntry QLabel#lblPartyCredits,QDialog#ReceiptEntry QLabel#lblPartyTotalBalance,QDialog#ReceiptEntry QLabel#lblPartyChequesOut,QDialog#ReceiptEntry QLabel#lblPartyAfterThis{font-size:13px;font-weight:700;color:#111827}
QDialog#ReceiptEntry QFrame#frameIdentity{background-color:#ECFDF5;border:1px solid #A7F3D0;border-radius:6px}
QDialog#ReceiptEntry QLabel[figureCaption="true"]{font-size:10px;font-weight:700;letter-spacing:0.7px;color:#047857}
QDialog#ReceiptEntry QLabel[figureValue="true"]{font-size:15px;font-weight:700;color:#065F46}
QDialog#ReceiptEntry QLabel#lblIdentityHint{font-size:11px;color:#4B5563}
QDialog#ReceiptEntry QLabel#lblBanner{background-color:#FEF3C7;border:1px solid #FCD34D;border-radius:10px;padding:2px 10px;color:#92400E;font-size:11px}
QDialog#ReceiptEntry QLabel#lblPdcNote{font-size:11px;color:#6B7280}
QDialog#ReceiptEntry QLabel#lblBillsTotals{font-size:11px;color:#4B5563}
QDialog#ReceiptEntry QLabel#lblOtherHint{font-size:11px;color:#6B7280}
QDialog#ReceiptEntry QLabel#lblEquals{font-size:18px;font-weight:700;color:#065F46}
QDialog#PaymentEntry,QWidget QDialog#PaymentEntry,QDialog#PaymentEntry QDialog{background-color:#F4F5F7}
QDialog#PaymentEntry QLabel#lblFormTitle{font-size:19px;font-weight:700;color:#111827}
QDialog#PaymentEntry QLabel#lblSubtitle{font-size:11px;color:#6B7280}
QDialog#PaymentEntry QLabel#lblStatusPill{font-size:11px;font-weight:700;letter-spacing:0.5px;padding:4px 12px;border-radius:10px;background-color:#FEF3C7;color:#92400E}
QDialog#PaymentEntry QLabel#lblBillsHeading,QDialog#PaymentEntry QLabel#lblTendersHeading{font-size:11px;font-weight:700;letter-spacing:0.6px;color:#7B1113}
QDialog#PaymentEntry QLabel[caption="true"]{font-size:10px;font-weight:700;color:#6B7280;letter-spacing:0.4px}
QDialog#PaymentEntry QFrame#framePartyDetail QLabel#lblPartyHeading{color:#1E40AF}
QDialog#PaymentEntry QFrame#frameCheques QLabel#lblChequesHeading{color:#92400E}
QDialog#PaymentEntry QFrame#framePartyDetail QLabel#lblPartyAddress,QDialog#PaymentEntry QFrame#framePartyDetail QLabel#lblPartyMobile{color:#1E293B;font-weight:600}
QDialog#PaymentEntry QFrame#frameHeader{background-color:#FFFFFF;border:1px solid #E5E7EB;border-radius:6px}
QDialog#PaymentEntry QFrame#framePartyDetail{background-color:#F5F8FC;border:1px solid #C7D9EE;border-radius:6px}
QDialog#PaymentEntry QFrame#frameLastPayments{background-color:#FAFAFA;border:1px solid #E5E7EB;border-radius:6px}
QDialog#PaymentEntry QFrame#frameCheques{background-color:#FFFBEB;border:1px solid #FCD34D;border-radius:6px}
QDialog#PaymentEntry QLabel#lblPartyHeading,QDialog#PaymentEntry QLabel#lblPanelsHeading,QDialog#PaymentEntry QLabel#lblChequesHeading{font-size:11px;font-weight:700;letter-spacing:0.6px;color:#7B1113}
QDialog#PaymentEntry QLabel#capGroup,QDialog#PaymentEntry QLabel#capTerms,QDialog#PaymentEntry QLabel#capTds,QDialog#PaymentEntry QLabel#capOutstanding,QDialog#PaymentEntry QLabel#capOverdue,QDialog#PaymentEntry QLabel#capCreditsHeld,QDialog#PaymentEntry QLabel#capTotalBalance,QDialog#PaymentEntry QLabel#capChequesOut,QDialog#PaymentEntry QLabel#capAfterThis,QDialog#PaymentEntry QLabel#capBank,QDialog#PaymentEntry QLabel#capFavouring,QDialog#PaymentEntry QLabel#capPaymentNo,QDialog#PaymentEntry QLabel#capDate,QDialog#PaymentEntry QLabel#capSalesman,QDialog#PaymentEntry QLabel#capTheirRef,QDialog#PaymentEntry QLabel#capTheirRefDate,QDialog#PaymentEntry QLabel#capOurRef,QDialog#PaymentEntry QLabel#capNarration{font-size:9px;font-weight:700;letter-spacing:0.5px;color:#6B7280}
QDialog#PaymentEntry QLabel#lblPartyGroup,QDialog#PaymentEntry QLabel#lblPartyTds,QDialog#PaymentEntry QLabel#lblPartyBank,QDialog#PaymentEntry QLabel#lblPartyFavouring{font-size:12px;color:#111827}
QDialog#PaymentEntry QLabel#lblPartyOutstanding,QDialog#PaymentEntry QLabel#lblPartyOverdue,QDialog#PaymentEntry QLabel#lblPartyCredits,QDialog#PaymentEntry QLabel#lblPartyTotalBalance,QDialog#PaymentEntry QLabel#lblPartyChequesOut,QDialog#PaymentEntry QLabel#lblPartyAfterThis{font-size:13px;font-weight:700;color:#111827}
QDialog#PaymentEntry QFrame#frameIdentity{background-color:#ECFDF5;border:1px solid #A7F3D0;border-radius:6px}
QDialog#PaymentEntry QLabel[figureCaption="true"]{font-size:10px;font-weight:700;letter-spacing:0.7px;color:#047857}
QDialog#PaymentEntry QLabel[figureValue="true"]{font-size:15px;font-weight:700;color:#065F46}
QDialog#PaymentEntry QLabel#lblIdentityHint{font-size:11px;color:#4B5563}
QDialog#PaymentEntry QLabel#lblBanner{background-color:#FEF3C7;border:1px solid #FCD34D;border-radius:10px;padding:2px 10px;color:#92400E;font-size:11px}
QDialog#PaymentEntry QLabel#lblPdcNote{font-size:11px;color:#6B7280}
QDialog#PaymentEntry QLabel#lblBillsTotals{font-size:11px;color:#4B5563}
QDialog#PaymentEntry QLabel#lblOtherHint{font-size:11px;color:#6B7280}
QDialog#PaymentEntry QLabel#lblEquals{font-size:18px;font-weight:700;color:#065F46}
QDialog#OpeningBalanceEntry,QWidget QDialog#OpeningBalanceEntry,QDialog#OpeningBalanceEntry QDialog{background-color:#FFFFFF}
QDialog#OpeningBalanceEntry QLabel#lblFormTitle{font-size:19px;font-weight:700;color:#111827}
QDialog#OpeningBalanceEntry QLabel#lblSubtitle{font-size:11px;color:#6B7280}
QDialog#OpeningBalanceEntry QLabel#lblStatusPill{font-size:11px;font-weight:700;letter-spacing:0.5px;padding:4px 12px;border-radius:10px;background-color:#DCFCE7;color:#166534}
QDialog#OpeningBalanceEntry QLabel#lblLedgersHeading,QDialog#OpeningBalanceEntry QLabel#lblBillsHeading{font-size:11px;font-weight:700;letter-spacing:0.6px;color:#7B1113}
QDialog#OpeningBalanceEntry QFrame#frameTotals,QDialog#OpeningBalanceEntry QFrame#frameBillBand{background-color:#ECFDF5;border:1px solid #A7F3D0;border-radius:6px}
QDialog#OpeningBalanceEntry QLabel[figureCaption="true"]{font-size:10px;font-weight:700;letter-spacing:0.7px;color:#047857}
QDialog#OpeningBalanceEntry QLabel[figureValue="true"]{font-size:16px;font-weight:700;color:#065F46}
QDialog#OpeningBalanceEntry QLabel#lblPlug,QDialog#OpeningBalanceEntry QLabel#lblServerTb{font-size:11px;color:#4B5563}
QDialog#OpeningBalanceEntry QLabel#lblBanner{background-color:#FFFBEB;border:1px solid #FDE68A;border-radius:6px;padding:8px 10px;color:#92400E;font-size:11px}
QDialog#OpeningBalanceEntry QLabel#lblScopeCaption{color:#4B5563;font-size:12px}
QDialog#OpeningBalanceEntry QLabel#lblHint{color:#6B7280;font-size:11px}
QDialog#OpeningBalanceEntry QComboBox{padding:5px 8px;border:1px solid #D1D5DB;border-radius:6px}
QDialog#OpeningBalanceEntry QLabel#lblBanner{background-color:#FEF3C7;border:1px solid #FCD34D;border-radius:6px;padding:6px;color:#92400E}
QDialog#OpeningBalanceEntry QLabel#lblBillParty{font-weight:700;color:#111827}
QDialog#OpeningBalanceEntry QLabel#lblPlug{color:#6B7280}
QDialog#OpeningBalanceEntry QLabel#lblServerTb{color:#6B7280}
QDialog#OpeningBalanceEntry QLabel#lblHint{color:#6B7280}
QDialog#LedgerMapEntry,QWidget QDialog#LedgerMapEntry,QDialog#LedgerMapEntry QDialog{background-color:#FFFFFF}
QDialog#LedgerMapEntry QLabel#lblFormTitle{font-size:19px;font-weight:700;color:#111827}
QDialog#LedgerMapEntry QLabel#lblSubtitle{font-size:11px;color:#6B7280}
QDialog#LedgerMapEntry QLabel#lblStatusPill{font-size:11px;font-weight:700;letter-spacing:0.5px;padding:4px 12px;border-radius:10px;background-color:#DCFCE7;color:#166534}
QDialog#LedgerMapEntry QLabel#lblGridHeading{font-size:11px;font-weight:700;letter-spacing:0.6px;color:#7B1113}
QDialog#LedgerMapEntry QLabel#lblWhy{background-color:#F9FAFB;border:1px solid #E5E7EB;border-radius:6px;padding:8px 10px;color:#4B5563;font-size:11px}
QDialog#LedgerMapEntry QLabel#lblBanner{background-color:#FFFBEB;border:1px solid #FDE68A;border-radius:6px;padding:8px 10px;color:#92400E;font-size:11px}
QDialog#LedgerMapEntry QLabel#lblHint{color:#6B7280;font-size:11px}
QDialog#VoucherRegisterEntry,QWidget QDialog#VoucherRegisterEntry,QDialog#VoucherRegisterEntry QDialog{background-color:#F4F5F7}
QDialog#VoucherRegisterEntry QLabel#lblTitle{font-size:19px;font-weight:700;color:#111827}
QDialog#VoucherRegisterEntry QLabel#lblContext{font-size:11px;color:#6B7280}
QDialog#VoucherRegisterEntry QLabel#lblStatus{font-size:11px;font-weight:700;letter-spacing:0.5px;padding:4px 12px;border-radius:10px;background-color:#FEF3C7;color:#92400E}
QDialog#VoucherRegisterEntry QLabel#lblNoTypes{font-size:13px;color:#991B1B;padding:18px}
QDialog#VoucherRegisterEntry QFrame#frameTypes,QDialog#VoucherRegisterEntry QFrame#frameRules{background-color:#FFFFFF;border:1px solid #E5E7EB;border-radius:6px}
QDialog#VoucherRegisterEntry QLabel#lblOpenedFrom{font-size:11px;color:#6B7280}
QDialog#VoucherRegisterEntry QFrame#frameRules QLabel[role="cap"]{font-size:10px;color:#6B7280}
QDialog#VoucherRegisterEntry QFrame#frameRules QLabel[role="val"]{font-size:12px;font-weight:600;color:#111827}
QDialog#VoucherRegisterEntry QGroupBox{background-color:#FFFFFF;border:1px solid #E5E7EB;border-radius:6px;margin-top:14px;padding-top:8px;font-weight:600;color:#374151}
QDialog#VoucherRegisterEntry QGroupBox::title{subcontrol-origin:margin;left:10px;padding:0 4px}
QDialog#VoucherRegisterEntry QLabel#lblFacts{font-size:11px;color:#374151}
QDialog#VoucherRegisterEntry QLabel#lblHint{font-size:11px;color:#6B7280}
QDialog#VoucherRegisterEntry QLabel#lblTotals{font-size:12px;color:#374151}
QDialog#VoucherRegisterEntry QLabel#lblDifference{font-size:12px;font-weight:700;padding:3px 10px;border-radius:9px;background-color:#DCFCE7;color:#166534}
QDialog#VoucherRegisterEntry QLabel#lblStale{font-size:11px;color:#92400E}
QDialog#VoucherRegisterEntry QLabel#lblRuleHead{font-weight:700;color:#111827}
QDialog#VoucherRegisterEntry QLabel#lblPostDated{color:#B45309}
QDialog#ReceivedCheques,QWidget QDialog#ReceivedCheques,QDialog#ReceivedCheques QDialog{background-color:#F7F8FA}
QDialog#ReceivedCheques QLabel#lblFormTitle{font-size:20px;font-weight:800;color:#0F172A}
QDialog#ReceivedCheques QLabel#lblScope{font-size:11px;color:#64748B}
QDialog#ReceivedCheques QLabel[sectionHeading="true"]{font-size:10px;font-weight:800;letter-spacing:0.9px;color:#7B1113}
QDialog#ReceivedCheques QFrame#frameSummary{background:transparent;border:none}
QDialog#ReceivedCheques QFrame[tile="true"]{border-radius:8px;border:1px solid;padding:2px}
QDialog#ReceivedCheques QFrame#tileInHand{background-color:#FFFBEB;border-color:#FCD34D}
QDialog#ReceivedCheques QFrame#tileWithBank{background-color:#EFF6FF;border-color:#93C5FD}
QDialog#ReceivedCheques QFrame#tileBounced{background-color:#FEF2F2;border-color:#FCA5A5}
QDialog#ReceivedCheques QFrame#tileCleared{background-color:#F0FDF4;border-color:#86EFAC}
QDialog#ReceivedCheques QFrame#tileTotal{background-color:#1E293B;border-color:#0F172A}
QDialog#ReceivedCheques QFrame#tileTotal QLabel[figureCaption="true"]{color:#94A3B8}
QDialog#ReceivedCheques QFrame#tileTotal QLabel[figureValue="true"]{color:#FFFFFF}
QDialog#ReceivedCheques QFrame#tileTotal QLabel[figureCount="true"]{color:#94A3B8}
QDialog#ReceivedCheques QLabel[figureCaption="true"]{font-size:10px;font-weight:800;letter-spacing:0.8px}
QDialog#ReceivedCheques QFrame#tileInHand QLabel[figureCaption="true"]{color:#92400E}
QDialog#ReceivedCheques QFrame#tileWithBank QLabel[figureCaption="true"]{color:#1E40AF}
QDialog#ReceivedCheques QFrame#tileBounced QLabel[figureCaption="true"]{color:#991B1B}
QDialog#ReceivedCheques QFrame#tileCleared QLabel[figureCaption="true"]{color:#166534}
QDialog#ReceivedCheques QLabel[figureValue="true"]{font-size:19px;font-weight:800}
QDialog#ReceivedCheques QFrame#tileInHand QLabel[figureValue="true"]{color:#78350F}
QDialog#ReceivedCheques QFrame#tileWithBank QLabel[figureValue="true"]{color:#1E3A8A}
QDialog#ReceivedCheques QFrame#tileBounced QLabel[figureValue="true"]{color:#7F1D1D}
QDialog#ReceivedCheques QFrame#tileCleared QLabel[figureValue="true"]{color:#14532D}
QDialog#ReceivedCheques QLabel[figureCount="true"]{font-size:10px;color:#64748B}
QDialog#ReceivedCheques QLabel#lblTie{font-size:11px;color:#475569}
QDialog#ReceivedCheques QFrame#frameFilters{background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px}
QDialog#ReceivedCheques QCheckBox{font-size:12px;color:#334155;spacing:6px}
QDialog#ReceivedCheques QLineEdit#txtSearch{border:1px solid #CBD5E1;border-radius:6px;padding:5px 8px;background:#FFFFFF}
QDialog#ReceivedCheques QLineEdit#txtSearch:focus{border-color:#7B1113}
QDialog#ReceivedCheques QFrame#frameRegister{background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px}
QDialog#ReceivedCheques QLabel#lblCount{font-size:11px;color:#475569}
QDialog#ReceivedCheques QFrame#frameDetail{background-color:#F1F5F9;border:1px solid #E2E8F0;border-left:3px solid #7B1113;border-radius:6px}
QDialog#ReceivedCheques QLabel#lblDetail{font-size:12px;color:#1E293B}
QDialog#ReceivedCheques QLabel#lblDetailChain{font-size:11px;font-style:italic;color:#64748B}
QDialog#ReceivedCheques QLabel#lblSelection{font-size:12px;font-weight:700;color:#0F172A;background-color:#E2E8F0;border-radius:10px;padding:4px 12px}
QDialog#ReceivedCheques QFrame#framePanel{background-color:#FFFFFF;border:1px solid #CBD5E1;border-top:3px solid #7B1113;border-radius:8px}
QDialog#ReceivedCheques QLabel#lblPanelTitle{font-size:14px;font-weight:800;color:#0F172A}
QDialog#ReceivedCheques QLabel#lblPanelWhy{font-size:11px;font-weight:600;color:#B91C1C}
QDialog#IssuedCheques,QWidget QDialog#IssuedCheques,QDialog#IssuedCheques QDialog{background-color:#F7F8FA}
QDialog#IssuedCheques QLabel#lblFormTitle{font-size:20px;font-weight:800;color:#0F172A}
QDialog#IssuedCheques QLabel#lblScope{font-size:11px;color:#64748B}
QDialog#IssuedCheques QFrame#frameSummary{background:transparent;border:none}
QDialog#IssuedCheques QFrame[tile="true"]{border-radius:8px;border:1px solid;padding:2px}
QDialog#IssuedCheques QFrame#tileOutstanding{background-color:#FFFBEB;border-color:#FCD34D}
QDialog#IssuedCheques QFrame#tilePostDated{background-color:#EFF6FF;border-color:#93C5FD}
QDialog#IssuedCheques QFrame#tileReturned{background-color:#FEF2F2;border-color:#FCA5A5}
QDialog#IssuedCheques QFrame#tileLeaves{background-color:#F0FDF4;border-color:#86EFAC}
QDialog#IssuedCheques QFrame#tileTotal{background-color:#1E293B;border-color:#0F172A}
QDialog#IssuedCheques QLabel[figureCaption="true"]{font-size:10px;font-weight:800;letter-spacing:0.8px}
QDialog#IssuedCheques QFrame#tileOutstanding QLabel[figureCaption="true"]{color:#92400E}
QDialog#IssuedCheques QFrame#tilePostDated QLabel[figureCaption="true"]{color:#1E40AF}
QDialog#IssuedCheques QFrame#tileReturned QLabel[figureCaption="true"]{color:#991B1B}
QDialog#IssuedCheques QFrame#tileLeaves QLabel[figureCaption="true"]{color:#166534}
QDialog#IssuedCheques QFrame#tileTotal QLabel[figureCaption="true"]{color:#94A3B8}
QDialog#IssuedCheques QLabel[figureValue="true"]{font-size:19px;font-weight:800;color:#0F172A}
QDialog#IssuedCheques QFrame#tileTotal QLabel[figureValue="true"]{color:#FFFFFF}
QDialog#IssuedCheques QLabel[figureCount="true"]{font-size:10px;color:#64748B}
QDialog#IssuedCheques QFrame#tileTotal QLabel[figureCount="true"]{color:#94A3B8}
QDialog#IssuedCheques QFrame#frameFilters,QDialog#IssuedCheques QFrame#frameRegister{background-color:#FFFFFF;border:1px solid #E2E8F0;border-radius:8px}
QDialog#IssuedCheques QCheckBox{font-size:12px;color:#334155;spacing:6px}
QDialog#IssuedCheques QLineEdit#txtSearch{border:1px solid #CBD5E1;border-radius:6px;padding:5px 8px;background:#FFFFFF}
QDialog#IssuedCheques QLineEdit#txtSearch:focus{border-color:#7B1113}
QDialog#IssuedCheques QLabel#lblCount{font-size:11px;color:#475569}
QDialog#IssuedCheques QFrame#frameDetail{background-color:#F1F5F9;border:1px solid #E2E8F0;border-left:3px solid #7B1113;border-radius:6px}
QDialog#IssuedCheques QLabel#lblDetail{font-size:12px;color:#1E293B}
QDialog#IssuedCheques QLabel#lblDetailChain{font-size:11px;font-style:italic;color:#64748B}
QDialog#IssuedCheques QLabel#lblSelection{font-size:12px;font-weight:700;color:#0F172A;background-color:#E2E8F0;border-radius:10px;padding:4px 12px}
QDialog#IssuedCheques QLabel#lblHint{font-size:11px;color:#64748B}
QDialog#ItemQtyPriceEntry,QWidget QDialog#ItemQtyPriceEntry,QDialog#ItemQtyPriceEntry QDialog{background-color:#FBF2F2}
QDialog#ItemQtyPriceEntry QLabel#lblBarcode{font-weight:bold}
QDialog#ItemQtyPriceEntry QLabel#lblItemName{font-weight:bold}
QDialog#ItemQtyPriceEntry QFrame#ruleItem,QDialog#ItemQtyPriceEntry QFrame#ruleSlabs{color:#E5E7EB}
QDialog#ItemQtyPriceEntry QLabel[cap="true"]{color:#6B7280}
QDialog#ItemQtyPriceEntry QLabel#lblItemPrices{color:#374151;padding:2px 0}
QDialog#ItemEntry,QWidget QDialog#ItemEntry,QDialog#ItemEntry QDialog{background-color:#FBF2F2}
QDialog#ItemEntry QLabel#lblBasicInfoHeading_4{color:#2563EB;letter-spacing:0.3px}
QDialog#ItemEntry QLabel#lblUnitConversionHeading_2{color:#2563EB;letter-spacing:0.3px}
QDialog#ItemEntry QLabel#lblUnitConversionHeading{color:#2563EB;letter-spacing:0.3px}
QDialog#ItemEntry QLabel#lblBasicInfoHeading_2{color:#2563EB;letter-spacing:0.3px}
QDialog#StockAdjustmentEntry QFrame[card="true"]{background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px}
QDialog#StockAdjustmentEntry QLabel[cardTitle="true"]{color:#7B1113;font-weight:bold}
QDialog#StockAdjustmentEntry QLabel#lblScope{color:#6B7280;font-size:12px;padding-right:10px}
QDialog#StockAdjustmentEntry Line#lineTitle *{color:#E5E7EB}
QDialog#StockAdjustmentEntry QLineEdit#txtVoucherNo *{background:#F3F4F6;color:#6B7280}
QDialog#StockAdjustmentEntry QLabel#lblTotalOut{color:#B42318}
QDialog#StockAdjustmentEntry QLabel#lblAccounts{font-family:monospace}
QDialog#StockAdjustmentEntry QLabel#lblValidation{background:#FDECEC;color:#B42318;padding:8px 14px;border-radius:4px;font-weight:600}
QDialog#StockAdjustmentEntry QLabel#lblHint{color:#8b1a1a}
QDialog#StockAdjustmentEntry QLabel#lblStatus[nexTone="posted"]{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:#15803D;background:#E8F5EA}
QDialog#StockAdjustmentEntry QLabel#lblStatus[nexTone="cancelled"]{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:#B42318;background:#FDE8E8}
QDialog#StockAdjustmentEntry QLabel#lblStatus[nexTone="draft"]{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:#B45309;background:#FEF3E2}
QDialog#StockAdjustmentEntry QFrame#frameGodown{background:{{primary.soft}};border:1px solid {{primary.soft.border}};border-radius:6px}
QDialog#StockAdjustmentEntry QFrame#frameGodown QLabel#lblGodown{color:{{primary}};font-weight:bold}
QDialog#StockAdjustmentEntry QFrame#frameGodown[nexTone="missing"]{background:#FEF2F2;border:1px solid #F87171}
QDialog#StockAdjustmentEntry QFrame#frameGodown[nexTone="missing"] QLabel#lblGodown{color:#B42318}
QDialog#StockAdjustmentEntry QFrame#frameButtons{background:#F8FAFC;border-top:1px solid #E5E7EB}
QDialog#StockAdjustmentEntry QLabel#lblRelotBalance[nexTone="good"]{background:#E8F5EA;color:#15803D;padding:6px 12px;border-radius:4px;font-weight:600}
QDialog#StockAdjustmentEntry QLabel#lblRelotBalance[nexTone="bad"]{background:#FDECEC;color:#B42318;padding:6px 12px;border-radius:4px;font-weight:600}
QDialog#OpeningStockEntry QLabel[cap="true"]{color:#6B7280}
QDialog#OpeningStockEntry QFrame[card="true"]{background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px}
QDialog#OpeningStockEntry Line#lineTitle *{color:#E5E7EB}
QDialog#OpeningStockEntry QFrame#frameTotals QLabel[cap="true"]{color:#6B7280;font-weight:normal}
QDialog#OpeningStockEntry QFrame#frameTotals QLabel#sepTotals1,QDialog#OpeningStockEntry QFrame#frameTotals QLabel#sepTotals2,QDialog#OpeningStockEntry QFrame#frameTotals QLabel#sepTotals3{color:#CBD5E1;font-weight:normal;padding:0 6px}
QDialog#OpeningStockEntry QFrame#frameTotals QLabel#lblTotalValue{color:#7B1113;font-weight:bold;font-size:14px}
QDialog#OpeningStockEntry QLabel#lblHint{color:#8b1a1a}
QDialog#OpeningStockEntry QFrame#frameButtons{background:#F8FAFC;border-top:1px solid #E5E7EB}
QDialog#OpeningStockEntry QLabel#lblStatus[nexTone="posted"]{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:#15803D;background:#E8F5EA}
QDialog#OpeningStockEntry QLabel#lblStatus[nexTone="cancelled"]{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:#B42318;background:#FDE8E8}
QDialog#OpeningStockEntry QLabel#lblStatus[nexTone="draft"]{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:#B45309;background:#FEF3E2}
QDialog#OpeningStockEntry QFrame#frameGodown{background:{{primary.soft}};border:1px solid {{primary.soft.border}};border-radius:6px}
QDialog#OpeningStockEntry QFrame#frameGodown QLabel#lblGodown{color:{{primary}};font-weight:bold}
QDialog#OpeningStockEntry QFrame#frameGodown[nexTone="missing"]{background:#FEF2F2;border:1px solid #F87171}
QDialog#OpeningStockEntry QFrame#frameGodown[nexTone="missing"] QLabel#lblGodown{color:#B42318}
QDialog#TxnKeysDialog QLabel#keysTitle{color:{{text}};font-size:16px;font-weight:bold;padding-bottom:2px}
QDialog#TxnKeysDialog QLabel#keysSection{color:{{primary}};font-size:11px;font-weight:bold;border-bottom:1px solid {{border}};padding:6px 0 4px 0}
QDialog#TxnKeysDialog QLabel#keysCap{color:{{text}};background:{{surface.alt}};border:1px solid {{border}};border-bottom:2px solid {{border}};border-radius:4px;padding:2px 10px;font-weight:bold;min-width:36px}
QDialog#PriceChangeLog,QDialog#PriceLogDetail,QDialog#PriceLogHistory{background-color:{{surface}}}
QDialog#PriceChangeLog QLabel#lblFormTitle{font-size:20px;font-weight:bold;color:{{text}}}
QDialog#PriceChangeLog QLabel#lblScope{color:{{text.muted}};font-size:12px}
QDialog#PriceChangeLog QLabel[cap="true"]{color:{{text.muted}}}
QDialog#PriceChangeLog QFrame[card="true"]{background:{{surface.alt}};border:1px solid {{border}};border-radius:6px}
QDialog#PriceChangeLog QLabel#lblGaps{font-size:11px;font-weight:bold;padding:3px 10px;border-radius:10px}
QDialog#PriceChangeLog QLabel#lblGaps[nexTone="ok"]{color:{{success}};background:{{success.bg}}}
QDialog#PriceChangeLog QLabel#lblGaps[nexTone="bad"]{color:{{danger}};background:{{danger.bg}}}
QDialog#PriceChangeLog QPushButton#dayChip{text-align:left;padding:4px 12px;border:1px solid {{border}};border-radius:6px;background:{{surface}};color:{{text}};font-size:11px}
QDialog#PriceChangeLog QPushButton#dayChip:hover{border-color:{{primary}};background:{{primary.soft}}}
QDialog#PriceChangeLog QLabel#lblTotals{color:{{text}};font-weight:600}
QDialog#PriceChangeLog QLabel#lblHint{color:{{text.muted}};font-size:11px}
QDialog#PriceChangeLog QFrame#frameButtons{background:{{surface.alt}};border-top:1px solid {{border}}}
QDialog#PriceLogDetail QLabel#plTitle,QDialog#PriceLogHistory QLabel#plTitle{font-size:15px;font-weight:bold;color:{{text}}}
QDialog#PriceLogDetail QLabel#plMeta,QDialog#PriceLogHistory QLabel#plMeta{color:{{text.muted}};font-size:11px}
QDialog#PriceLogDetail QLabel#plReason{color:{{warning}};background:{{warning.bg}};border-radius:4px;padding:4px 8px;font-weight:600}
QDialog#PriceLogDetail QLabel#plSame{color:{{text.muted}};font-size:11px}
QDialog#QuickRateDialog QLabel#qrSide{color:{{text}};font-weight:600;font-size:11px}
QDialog#QuickRateDialog QLabel#qrLive{background:{{surface.alt}};border:1px solid {{border}};border-radius:6px;padding:6px 10px;color:{{text}}}
QDialog#QuickRateDialog QLabel#qrLive[nexTone="warn"]{background:{{warning.bg}};color:{{warning}};border-color:{{warning}}}
QDialog#QuickRateDialog QLabel#qrSection{color:{{text}};font-weight:bold;padding-top:4px}
QDialog#PhysicalStockEntry QLabel[cap="true"]{color:#6B7280}
QDialog#PhysicalStockEntry QFrame[card="true"]{background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px}
QDialog#PhysicalStockEntry Line#lineTitle *{color:#E5E7EB}
QDialog#PhysicalStockEntry QFrame#frameTotals QLabel{color:#111827;font-weight:600}
QDialog#PhysicalStockEntry QFrame#frameTotals QLabel[cap="true"]{color:#6B7280;font-weight:normal}
QDialog#PhysicalStockEntry QFrame#frameTotals QLabel#sepTotals1,QDialog#PhysicalStockEntry QFrame#frameTotals QLabel#sepTotals2,QDialog#PhysicalStockEntry QFrame#frameTotals QLabel#sepTotals3,QDialog#PhysicalStockEntry QFrame#frameTotals QLabel#sepTotals4{color:#CBD5E1;font-weight:normal;padding:0 6px}
QDialog#PhysicalStockEntry QFrame#frameTotals QLabel#lblNetValue{color:#7B1113;font-weight:bold;font-size:14px}
QDialog#PhysicalStockEntry QLabel#lblHint{color:#8b1a1a}
QDialog#PhysicalStockEntry QFrame#frameButtons{background:#F8FAFC;border-top:1px solid #E5E7EB}
QDialog#PhysicalStockEntry QLabel#lblStatus[nexTone="posted"]{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:#15803D;background:#E8F5EA}
QDialog#PhysicalStockEntry QLabel#lblStatus[nexTone="cancelled"]{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:#B42318;background:#FDE8E8}
QDialog#PhysicalStockEntry QLabel#lblStatus[nexTone="draft"]{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:#B45309;background:#FEF3E2}
QDialog#PhysicalStockEntry QFrame#frameGodown{background:{{primary.soft}};border:1px solid {{primary.soft.border}};border-radius:6px}
QDialog#PhysicalStockEntry QFrame#frameGodown QLabel#lblGodown{color:{{primary}};font-weight:bold}
QDialog#PhysicalStockEntry QFrame#frameGodown[nexTone="missing"]{background:#FEF2F2;border:1px solid #F87171}
QDialog#PhysicalStockEntry QFrame#frameGodown[nexTone="missing"] QLabel#lblGodown{color:#B42318}
QDialog#ChangeSellingPriceEntry QFrame[card="true"]{background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px}
QDialog#ChangeSellingPriceEntry QLabel#lblChangedChip{background:#FEF3C7;color:#B45309;font-weight:bold;font-size:11px;padding:3px 12px;border-radius:10px}
QDialog#ChangeSellingPriceEntry QLabel#lblHint{color:#8b1a1a}
QDialog#ChangeSellingPriceEntry QFrame#frameButtons{background:#F8FAFC;border-top:1px solid #E5E7EB}
QDialog#ChangeSellingPriceEntry QLabel#chipNew{background:#e8f5ea;color:#15803d;font-weight:bold;font-size:11px;padding:2px 10px;border-radius:9px}
QDialog#PromotionSchemeEntry,QWidget QDialog#PromotionSchemeEntry,QDialog#PromotionSchemeEntry QDialog{background-color:#FBF2F2}
QDialog#PromotionSchemeEntry QScrollArea#scrollScheme,QDialog#PromotionSchemeEntry QScrollArea#scrollScheme QScrollArea{border:none;background:transparent}
QDialog#PromotionSchemeEntry QLabel#lblIdentityHeading{color:#2563EB;font-weight:bold;letter-spacing:0.3px}
QDialog#PromotionSchemeEntry QFrame#ruleIdentity,QDialog#PromotionSchemeEntry QFrame#ruleIdentity *{color:#E5E7EB}
QDialog#PromotionSchemeEntry QLabel#lblOfferHeading{color:#2563EB;font-weight:bold;letter-spacing:0.3px}
QDialog#PromotionSchemeEntry QFrame#ruleOffer,QDialog#PromotionSchemeEntry QFrame#ruleOffer *{color:#E5E7EB}
QDialog#PromotionSchemeEntry QLabel#lblWhereHeading{color:#2563EB;font-weight:bold;letter-spacing:0.3px}
QDialog#PromotionSchemeEntry QFrame#ruleWhere,QDialog#PromotionSchemeEntry QFrame#ruleWhere *{color:#E5E7EB}
QDialog#PromotionSchemeEntry QLabel#lblWhenHeading{color:#2563EB;font-weight:bold;letter-spacing:0.3px}
QDialog#PromotionSchemeEntry QFrame#ruleWhen,QDialog#PromotionSchemeEntry QFrame#ruleWhen *{color:#E5E7EB}
QDialog#PromotionSchemeEntry QLabel#lblCapsHeading{color:#2563EB;font-weight:bold;letter-spacing:0.3px}
QDialog#PromotionSchemeEntry QFrame#ruleCaps,QDialog#PromotionSchemeEntry QFrame#ruleCaps *{color:#E5E7EB}
QDialog#PromotionSchemeEntry QLabel#lblBranchesHeading{color:#2563EB;font-weight:bold;letter-spacing:0.3px}
QDialog#PromotionSchemeEntry QFrame#ruleBranches,QDialog#PromotionSchemeEntry QFrame#ruleBranches *{color:#E5E7EB}
QDialog#PromotionSchemeEntry QLabel#lblHelptblBranches{color:#4B5563;background:#F9FAFB;border:1px solid #E5E7EB;border-radius:4px;padding:8px}
QDialog#PromotionSchemeEntry QLabel#lblPartiesHeading{color:#2563EB;font-weight:bold;letter-spacing:0.3px}
QDialog#PromotionSchemeEntry QFrame#ruleParties,QDialog#PromotionSchemeEntry QFrame#ruleParties *{color:#E5E7EB}
QDialog#PromotionSchemeEntry QLabel#lblHelptblParties{color:#4B5563;background:#F9FAFB;border:1px solid #E5E7EB;border-radius:4px;padding:8px}
QDialog#PromotionSchemeEntry QLabel#lblItemScopeHeading{color:#2563EB;font-weight:bold;letter-spacing:0.3px}
QDialog#PromotionSchemeEntry QFrame#ruleItemScope,QDialog#PromotionSchemeEntry QFrame#ruleItemScope *{color:#E5E7EB}
QDialog#PromotionSchemeEntry QLabel#lblHelptblItems{color:#4B5563;background:#F9FAFB;border:1px solid #E5E7EB;border-radius:4px;padding:8px}
QDialog#PromotionSchemeEntry QLabel#lblBandsHeading{color:#2563EB;font-weight:bold;letter-spacing:0.3px}
QDialog#PromotionSchemeEntry QFrame#ruleBands,QDialog#PromotionSchemeEntry QFrame#ruleBands *{color:#E5E7EB}
QDialog#PromotionSchemeEntry QLabel#lblHelptblSlabs{color:#4B5563;background:#F9FAFB;border:1px solid #E5E7EB;border-radius:4px;padding:8px}
QDialog#QuotationEntry{background-color:{{surface}}}
QDialog#QuotationEntry QGroupBox{border-radius:8px;padding:5px}
QDialog#QuotationEntry QGroupBox::title{subcontrol-origin:margin;subcontrol-position:top left;left:10px;padding:0 4px;color:#2563EB;font-weight:bold;letter-spacing:0.3px}
QDialog#QuotationEntry QLabel#lblTotalMargin{padding-right:10px}
QDialog#QuotationEntry QLabel#lblTotalSavings{padding-left:10px}
QDialog#QuotationEntry QLabel#lblContext{color:{{text.muted}};font-size:12px}
QDialog#QuotationEntry QFrame#frameQuick QToolButton[nexRole="iconTool"]{padding:2px}
QDialog#QuotationEntry QFrame#frame QLabel{color:{{text.muted}};font-size:12px;font-weight:normal}
QDialog#QuotationEntry QFrame#frame QLineEdit{padding:2px 7px}
QDialog#QuotationEntry QFrame#frame QComboBox{padding:2px 28px 2px 8px}
QDialog#QuotationEntry QFrame#frame QLineEdit:disabled{background-color:{{surface.alt}};color:{{text}}}
QDialog#QuotationEntry QFrame#frameTicks QCheckBox{color:{{text}}}
QDialog#QuotationEntry QLineEdit#txtQuoteRefno,QDialog#QuotationEntry QLineEdit#txtQuoteRefno *{font-weight:bold}
QDialog#QuotationEntry NexDoubleEdit#edtTotal,QDialog#QuotationEntry NexDoubleEdit#edtTotal *{background:transparent;border:none;font-weight:bold}
QDialog#SaleOrderEntry,QWidget QDialog#SaleOrderEntry,QDialog#SaleOrderEntry QDialog{background-color:#FBF2F2}
QDialog#SaleOrderEntry QGroupBox{border-radius:8px;padding:5px}
QDialog#SaleOrderEntry QGroupBox::title{subcontrol-origin:margin;subcontrol-position:top left;left:10px;padding:0 4px;color:#2563EB;font-weight:bold;letter-spacing:0.3px}
QDialog#SaleOrderEntry QLineEdit#txtOrderRefno,QDialog#SaleOrderEntry QLineEdit#txtOrderRefno *{font-weight:bold}
QDialog#SaleOrderEntry QLabel#lblTotalMargin{padding-right:10px}
QDialog#SaleOrderEntry QLabel#lblTotalSavings{padding-left:10px}
QDialog#SaleOrderEntry QLineEdit#valCrOverdue[nexTone="danger"]{color:#c01c28;font-weight:bold}
QDialog#SaleOrderEntry QLineEdit#valCrAvailable[nexTone="danger"]{color:#c01c28;font-weight:bold}
QDialog#SaleOrderEntry QLineEdit#valCrPending[nexTone="danger"]{color:#c01c28;font-weight:bold}
QDialog#SaleOrderEntry QLineEdit#valCrLimit[nexTone="danger"]{color:#c01c28;font-weight:bold}
QDialog#SaleOrderEntry QLabel#lblFormTitle{font-size:20px;font-weight:bold;color:{{text}};padding:0px}
QDialog#SaleOrderEntry QLabel#lblSubtitle{color:{{text.muted}};font-size:12px;padding:0px}
QDialog#SaleOrderEntry QLabel#lblAudit{color:{{text.muted}};font-size:11px;padding:0px}
QDialog#SaleOrderEntry QLabel#lblStatus{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:{{warning}};background:{{warning.bg}}}
QDialog#SaleOrderEntry QLabel#lblStatus[nexTone="confirmed"]{color:{{primary}};background:{{primary.soft}}}
QDialog#SaleOrderEntry QLabel#lblStatus[nexTone="completed"]{color:{{success}};background:{{success.bg}}}
QDialog#SaleOrderEntry QLabel#lblStatus[nexTone="cancelled"]{color:{{danger}};background:{{danger.bg}}}
QDialog#SaleOrderEntry QLabel#lblStatus[nexTone="partial"]{color:{{info}};background:{{info.bg}}}
QDialog#SaleOrderEntry QLabel#lblStatus[nexTone="closed"]{color:{{text.muted}};background:{{surface.alt}};border:1px solid {{border}};padding:2px 11px}
QDialog#SaleOrderEntry QLabel#lblStatus[nexTone="expired"]{color:{{danger}};background:{{warning.bg}}}
QDialog#SaleOrderEntry QLabel#lblFulfilStatus{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:{{info}};background:{{info.bg}}}
QDialog#SaleOrderEntry QLabel#lblSource{font-size:11px;font-weight:bold;padding:2px 10px;border-radius:10px;color:{{warning}};background:{{surface}};border:1px solid {{warning}}}
QDialog#SaleOrderEntry QFrame#frameQuick QToolButton{border:1px solid {{border}};border-radius:6px;padding:2px;background:{{surface}}}
QDialog#SaleOrderEntry QFrame#frameQuick QToolButton:hover{background:{{surface.alt}}}
QDialog#SaleOrderEntry QFrame#frameQuick QToolButton:disabled{background:{{surface.alt}};border:1px solid {{surface.alt}}}
QDialog#SaleOrderEntry QGroupBox#grpCredit QLineEdit#valAdvances[nexTone="success"],QDialog#SaleOrderEntry QGroupBox#grpCredit QLineEdit#valCreditNotes[nexTone="success"]{color:{{success}};font-weight:bold}
QDialog#SaleOrderEntry QLabel#lblStockInfo{color:{{text.muted}};font-size:11px;padding:2px 4px}
QDialog#SaleOrderEntry QFrame#frameTotals{background:{{surface.alt}};border:1px solid {{border}};border-radius:6px}
QDialog#SaleOrderEntry QFrame#frameTotals QLabel{background:transparent}
QDialog#SaleOrderEntry QFrame#frameTotals QLabel[nexRole="totalCap"]{color:{{text.muted}};font-size:11px}
QDialog#SaleOrderEntry QFrame#frameTotals QLabel#lblNetCap{font-weight:bold;letter-spacing:1px}
QDialog#SaleOrderEntry QFrame#frameTotals QLabel[nexRole="netValue"]{color:{{text}};font-size:20px;font-weight:bold}
QDialog#SaleOrderEntry QFrame#frameTotals QLabel[nexRole="totalValue"]{color:{{text}}}
QDialog#SaleOrderEntry QFrame#frameTotals QLabel#valBalanceDue{font-weight:bold}
QDialog#SaleOrderEntry QFrame#frameTotals QFrame#totalsRule{color:{{border}}}
QDialog#SaleOrderEntry QLabel#lblDeliveryHold{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:#6D28D9;background:#EDE9FE}
QDialog#SaleOrderEntry QGroupBox#grpPendingOrders{background:{{surface}};border:1px solid {{primary}};border-radius:8px;padding:2px;margin-top:0px}
QDialog#SaleOrderEntry QGroupBox#grpPendingOrders QLabel#lblPendingTitle{color:{{primary}};font-weight:bold;letter-spacing:0.3px;background:transparent}
QDialog#SaleOrderEntry QGroupBox#grpPendingOrders QLabel#lblPendingCount{color:{{text.muted}};font-size:11px;background:transparent}
QDialog#SaleOrderEntry QLabel#lblStockInfo[nexTone="warning"]{color:{{warning}};font-weight:bold}
QDialog#SaleOrderEntry QLineEdit:disabled,QDialog#SaleOrderEntry QComboBox:disabled{background-color:{{surface.alt}};color:{{text.muted}};border:1px solid {{border}}}
QDialog#LoyaltySchemeEntry QLabel#lblTitle{font-size:16px;font-weight:700}
QDialog#LoyaltySchemeEntry QLabel#lblSubTitle{color:#6B7280}
QDialog#LoyaltySchemeEntry QScrollArea#scrollScheme,QDialog#LoyaltySchemeEntry QScrollArea#scrollScheme QScrollArea{border:none;background:transparent}
QDialog#LoyaltySchemeEntry QLabel#lblHdr0laytabScheme{color:#2563EB;font-weight:bold;letter-spacing:0.3px}
QDialog#LoyaltySchemeEntry QFrame#ruleHdr0laytabScheme,QDialog#LoyaltySchemeEntry QFrame#ruleHdr0laytabScheme *{color:#E5E7EB}
QDialog#LoyaltySchemeEntry QLabel#lblHdr3laytabScheme{color:#2563EB;font-weight:bold;letter-spacing:0.3px}
QDialog#LoyaltySchemeEntry QFrame#ruleHdr3laytabScheme,QDialog#LoyaltySchemeEntry QFrame#ruleHdr3laytabScheme *{color:#E5E7EB}
QDialog#LoyaltySchemeEntry QLabel#lblHdr8laytabScheme{color:#2563EB;font-weight:bold;letter-spacing:0.3px}
QDialog#LoyaltySchemeEntry QFrame#ruleHdr8laytabScheme,QDialog#LoyaltySchemeEntry QFrame#ruleHdr8laytabScheme *{color:#E5E7EB}
QDialog#LoyaltySchemeEntry QLabel#lblHdr13laytabScheme{color:#2563EB;font-weight:bold;letter-spacing:0.3px}
QDialog#LoyaltySchemeEntry QFrame#ruleHdr13laytabScheme,QDialog#LoyaltySchemeEntry QFrame#ruleHdr13laytabScheme *{color:#E5E7EB}
QDialog#LoyaltySchemeEntry QLabel#lblHdr0laytabExpiry{color:#2563EB;font-weight:bold;letter-spacing:0.3px}
QDialog#LoyaltySchemeEntry QFrame#ruleHdr0laytabExpiry,QDialog#LoyaltySchemeEntry QFrame#ruleHdr0laytabExpiry *{color:#E5E7EB}
QDialog#LoyaltySchemeEntry QLabel#lblCaptblBranches{color:#7B1113;font-weight:700;padding-top:6px}
QDialog#LoyaltySchemeEntry QLabel#lblHelptabBranches{color:#4B5563;background:#F9FAFB;border:1px solid #E5E7EB;border-radius:4px;padding:8px}
QDialog#LoyaltySchemeEntry QLabel#lblCaptblParties{color:#7B1113;font-weight:700;padding-top:6px}
QDialog#LoyaltySchemeEntry QLabel#lblHelptabCustomers{color:#4B5563;background:#F9FAFB;border:1px solid #E5E7EB;border-radius:4px;padding:8px}
QDialog#LoyaltySchemeEntry QLabel#lblCaptblItems{color:#7B1113;font-weight:700;padding-top:6px}
QDialog#LoyaltySchemeEntry QLabel#lblHelptabItems{color:#4B5563;background:#F9FAFB;border:1px solid #E5E7EB;border-radius:4px;padding:8px}
QDialog#LoyaltySchemeEntry QLabel#lblCaptblSlabs{color:#7B1113;font-weight:700;padding-top:6px}
QDialog#LoyaltySchemeEntry QLabel#lblHelptabSlabs{color:#4B5563;background:#F9FAFB;border:1px solid #E5E7EB;border-radius:4px;padding:8px}
QDialog#LoyaltySchemeEntry QLabel#lblCaptblGifts{color:#7B1113;font-weight:700;padding-top:6px}
QDialog#LoyaltySchemeEntry QLabel#lblHelptabGifts{color:#4B5563;background:#F9FAFB;border:1px solid #E5E7EB;border-radius:4px;padding:8px}
QDialog#ChequeBooksScreen,QWidget QDialog#ChequeBooksScreen,QDialog#ChequeBooksScreen QDialog{background-color:#F4F5F7}
QDialog#ChequeBooksScreen QLabel#lblTitle{font-size:16pt;font-weight:700;color:#111827}
QDialog#SaleBillTender,QWidget QDialog#SaleBillTender,QDialog#SaleBillTender QDialog{background-color:#FBF2F2}
QDialog#SaleBillTender QGroupBox{border-radius:8px;padding:5px}
QDialog#SaleBillTender QGroupBox::title{subcontrol-origin:margin;subcontrol-position:top left;left:10px;padding:0 4px;color:#2563EB;font-weight:bold}
QDialog#SaleBillTender QLabel#lblHint{color:#666;font-size:11px}
QDialog#SaleBillTender QLabel#lblLastTender{color:#666;font-size:11px}
QDialog#SaleBillTender QLabel#lblTenderBar{background:#fafafa;color:#8b1a1a;font-weight:700;font-size:12px;padding:6px;border-top-left-radius:8px;border-top-right-radius:8px}
QDialog#SaleBillTender QTableWidget#tableTender,QDialog#SaleBillTender QTableWidget#tableTender QTableWidget{font:12pt}
QDialog#SaleBillTender QTableWidget#tableTender QHeaderView::section:vertical{width:118px}
QDialog#SaleBillTender QTableWidget#tableTender QLineEdit{border:none}
QDialog#SaleBillTender QTableWidget#tableTender,QDialog#SaleBillTender QTableWidget#tableTender QTableView{border:1px solid lightgray;gridline-color:gray}
QDialog#SaleBillTender NexDoubleEdit#lEBalance,QDialog#SaleBillTender NexDoubleEdit#lEBalance *{font:16pt;padding:0.2em;font-weight:bold;color:white;background:#A9A9A9}
QDialog#SaleBillTender NexDoubleEdit#lETotal{font:12pt;padding:2px 6px;font-weight:bold;color:white;border-radius:3px;background:#1E88E5}
QDialog#SaleBillTender NexDoubleEdit#lEServiceCharge{font:12pt;padding:2px 6px;font-weight:bold;color:white;border-radius:3px;background:#FB8C00}
QDialog#SaleBillTender NexDoubleEdit#lETender{font:12pt;padding:2px 6px;font-weight:bold;color:white;border-radius:3px;background:#43A047}
QDialog#SaleBillTender NexDoubleEdit#lEAdjusted{font:12pt;padding:2px 6px;font-weight:bold;color:white;border-radius:3px;background:#8E24AA}
QDialog#SaleBillTender NexDoubleEdit#lEBalance[nexTone="settled"]{font:12pt;padding:2px 6px;font-weight:bold;color:white;border-radius:3px;background:#A9A9A9}
QDialog#SaleBillTender NexDoubleEdit#lEBalance[nexTone="shortAdvance"]{font:12pt;padding:2px 6px;font-weight:bold;color:white;border-radius:3px;background:#FB8C00}
QDialog#SaleBillTender NexDoubleEdit#lEBalance[nexTone="short"]{font:12pt;padding:2px 6px;font-weight:bold;color:white;border-radius:3px;background:#FF4500}
QDialog#SaleBillTender NexDoubleEdit#lEBalance[nexTone="refund"]{font:12pt;padding:2px 6px;font-weight:bold;color:white;border-radius:3px;background:#006400}
QDialog#SaleBillTender QLabel#lblTcWarn{color:#b35900;font-size:11px}
QDialog#SaleBillTender QLabel#lblCashLimit[nexTone="ok"]{color:#666;padding:2px}
QDialog#SaleBillTender QLabel#lblCashLimit[nexTone="breached"]{color:#c01c28;font-weight:bold;padding:2px}
QDialog#PaymentEntry QLabel#lblStatusPill[nexTone="draft"]{background-color:#FEF3C7;color:#92400E}
QDialog#PaymentEntry QLabel#lblStatusPill[nexTone="posted"]{background-color:#DCFCE7;color:#166534}
QDialog#PaymentEntry QLabel#lblStatusPill[nexTone="cancelled"]{background-color:#FEE2E2;color:#991B1B}
QDialog#PaymentEntry QFrame#frameIdentity[nexTone="good"]{background-color:#ECFDF5;border:1px solid #A7F3D0;border-radius:6px}
QDialog#PaymentEntry QFrame#frameIdentity[nexTone="bad"]{background-color:#FEF2F2;border:1px solid #FECACA;border-radius:6px}
QDialog#PaymentEntry QLabel#lblDifference[nexTone="good"]{font-size:15px;font-weight:700;color:#065F46}
QDialog#PaymentEntry QLabel#lblDifference[nexTone="bad"]{font-size:15px;font-weight:700;color:#991B1B}
QDialog#PaymentEntry QLabel#lblPartyOverdue[nexTone="danger"]{color:#B91C1C}
QDialog#PaymentEntry QLabel#lblPartyCredits[nexTone="success"]{color:#15803D}
QDialog#PaymentEntry QLabel#lblPartyAfterThis[nexTone="info"]{color:#1D4ED8}
QDialog#ReceiptEntry QLabel#lblStatusPill[nexTone="draft"]{background-color:#FEF3C7;color:#92400E}
QDialog#ReceiptEntry QLabel#lblStatusPill[nexTone="posted"]{background-color:#DCFCE7;color:#166534}
QDialog#ReceiptEntry QLabel#lblStatusPill[nexTone="cancelled"]{background-color:#FEE2E2;color:#991B1B}
QDialog#ReceiptEntry QFrame#frameIdentity[nexTone="good"]{background-color:#ECFDF5;border:1px solid #A7F3D0;border-radius:6px}
QDialog#ReceiptEntry QFrame#frameIdentity[nexTone="bad"]{background-color:#FEF2F2;border:1px solid #FECACA;border-radius:6px}
QDialog#ReceiptEntry QLabel#lblDifference[nexTone="good"]{font-size:15px;font-weight:700;color:#065F46}
QDialog#ReceiptEntry QLabel#lblDifference[nexTone="bad"]{font-size:15px;font-weight:700;color:#991B1B}
QDialog#ReceiptEntry QLabel#lblPartyOverdue[nexTone="danger"]{color:#B91C1C}
QDialog#ReceiptEntry QLabel#lblPartyCredits[nexTone="success"]{color:#15803D}
QDialog#ReceiptEntry QLabel#lblPartyAfterThis[nexTone="info"]{color:#1D4ED8}
QDialog#PaymentEntry QLabel#lblPartyTds[nexTone="danger"]{color:#B91C1C}
QDialog#PaymentEntry QLabel#lblPartyTds[nexTone="warning"]{color:#B45309}
QDialog#OpeningBalanceEntry QLabel#lblServerTb[nexTone="warning"]{color:#92400E}
QDialog#OpeningBalanceEntry QFrame#frameTotals[nexTone="good"],QDialog#OpeningBalanceEntry QFrame#frameBillBand[nexTone="good"],QDialog#OpeningBalanceEntry QFrame[nexBand="good"]{background-color:#ECFDF5;border:1px solid #A7F3D0;border-radius:6px}
QDialog#OpeningBalanceEntry QFrame#frameTotals[nexTone="bad"],QDialog#OpeningBalanceEntry QFrame#frameBillBand[nexTone="bad"],QDialog#OpeningBalanceEntry QFrame[nexBand="bad"]{background-color:#FEF2F2;border:1px solid #FECACA;border-radius:6px}
QDialog#OpeningBalanceEntry QLabel[nexBand="good"][figureCaption="true"]{color:#047857}
QDialog#OpeningBalanceEntry QLabel[nexBand="good"][figureValue="true"]{color:#065F46}
QDialog#OpeningBalanceEntry QLabel[nexBand="bad"][figureCaption="true"]{color:#B91C1C}
QDialog#OpeningBalanceEntry QLabel[nexBand="bad"][figureValue="true"]{color:#991B1B}
QDialog#OpeningBalanceEntry QLabel#lblStatusPill[nexTone="good"]{background-color:#DCFCE7;color:#166534;font-size:11px;font-weight:700;padding:4px 12px;border-radius:10px}
QDialog#OpeningBalanceEntry QLabel#lblStatusPill[nexTone="bad"]{background-color:#FEE2E2;color:#991B1B;font-size:11px;font-weight:700;padding:4px 12px;border-radius:10px}
QDialog#LedgerMapEntry QLabel#lblStatusPill[nexTone="good"]{background-color:#DCFCE7;color:#166534}
QDialog#LedgerMapEntry QLabel#lblStatusPill[nexTone="bad"]{background-color:#FEE2E2;color:#991B1B}
QDialog#VoucherRegisterEntry QLabel#lblTotals[nexTone="stale"]{color:#9CA3AF}
QDialog#VoucherRegisterEntry QLabel#lblDifference[nexTone="good"]{background-color:#DCFCE7;color:#166534}
QDialog#VoucherRegisterEntry QLabel#lblDifference[nexTone="bad"]{background-color:#FEE2E2;color:#991B1B}
QDialog#VoucherRegisterEntry QLabel#lblStatus[nexTone="draft"]{background-color:#FEF3C7;color:#92400E}
QDialog#VoucherRegisterEntry QLabel#lblStatus[nexTone="posted"]{background-color:#DCFCE7;color:#166534}
QDialog#VoucherRegisterEntry QLabel#lblStatus[nexTone="cancelled"]{background-color:#F3F4F6;color:#374151}
QDialog#ReceivedCheques QLabel#lblSelection[nexTone="warning"]{color:#92400E;font-weight:700}
QDialog#IssuedCheques QLabel#lblSelection[nexTone="warning"]{color:#92400E;font-weight:700}
QLabel#lblBookFigures{color:#334155;font-weight:600}
QLabel#lblActionNote{color:#475569;font-size:11px}
QLabel#lblActionError{color:#B91C1C;font-weight:600}
QLabel#lblBeneficiaryNote{color:#6B7280;font-size:11px}
QLabel#lblPdcNotice{background-color:#FEF3C7;border:1px solid #FCD34D;border-radius:6px;padding:8px;color:#92400E;font-size:11px}
QLabel#lblChequeLeaf{color:#1D4ED8}
QLabel#lblNoChequeBook{background-color:#FEF2F2;border:1px solid #FECACA;border-radius:6px;padding:8px;color:#991B1B;font-size:11px}
QLabel#lblExceptionsHint{color:#6B7280}
QLabel#lblInstrumentHint{color:#6B7280}
QLabel#lblInstrumentAmount{color:#374151}
QLabel#lblInstrumentPdc{background:#FDF3E3;color:#B45309;border:1px solid #B45309;border-radius:5px;padding:6px}
QLabel#lblInstrumentError{color:#B91C1C}
QLabel#lblBillwiseTotals{color:#374151}
QLabel#lblSourcesStatus{color:#666}
QLabel#lblRetenderHead{font-weight:bold}
QLabel#lblRetenderStatus{color:#c01c28}
QLabel#lblRetenderNewSum[nexTone="good"]{color:#1a7f37;font-weight:bold}
QLabel#lblRetenderNewSum[nexTone="bad"]{color:#c01c28;font-weight:bold}
QLabel#lblPickNote{color:#555}
QLabel[nexRole="dlgTitle"]{font-size:18px;font-weight:bold;color:{{text}}}
QLabel[nexRole="dlgMuted"]{color:{{text.muted}}}
QLabel#lblBucketNote{background:#FEF6E7;color:#92400E;padding:8px 12px;border-radius:4px}
QDialog#NexComboEntry QLabel#label_3{font:italic}
QDialog#NexComboEntry QLabel#label_2{font:italic}
QDialog#NexComboEntry QLabel#lblCompletion{font:italic}
QDialog#NexComboEntry QCheckBox#chkWidth,QDialog#NexComboEntry QCheckBox#chkWidth *{font:italic}
QDialog#NexComboEntry QCheckBox#chkHeader,QDialog#NexComboEntry QCheckBox#chkHeader *{font:italic}
QDialog#GridMasterEntry QFrame#fGridDetail{background-color:skyblue}
QDialog#GridMasterSetting QTableWidget#tableColumns,QDialog#GridMasterSetting QTableWidget#tableColumns QTableWidget{background:white}
QDialog#PrintAssignments QLabel#lblTitle{font:20px;font-weight:bold;color:#111827;padding:2px 6px}
QDialog#PrintAssignments QLabel#lblSubtitle{color:#6B7280}
QDialog#PrintAssignments QLabel#lblMatrixNote{color:#6B7280}
QDialog#PrintAssignments QLabel#lblRowsNote{color:#6B7280}
QDialog#PrintAssignments QLabel#lblProblem{background-color:#FEF2F2;border:1px solid #FECACA;border-radius:6px;padding:8px;color:#991B1B}
QDialog#PrintAssignments QLabel#lblFootNote{color:#6B7280}
QDialog#PrintDesigner QLabel#lblTitle{font:20px;font-weight:bold;color:#111827;padding:2px 6px}
QDialog#PrintDesigner QLabel#chipWorking{font-size:11px;font-weight:bold;padding:3px 9px;border-radius:9px;color:#B45309;background:#FDF0DA}
QDialog#PrintDesigner QLabel#chipPublished{font-size:11px;font-weight:bold;padding:3px 9px;border-radius:9px;color:#15803D;background:#D6F0E0}
QDialog#PrintDesigner QLabel#chipFork{font-size:11px;font-weight:bold;padding:3px 9px;border-radius:9px;color:#6B7280;background:#EDF0F4}
QDialog#PrintDesigner QPushButton#btnUsedBy,QDialog#PrintDesigner QPushButton#btnUsedBy QPushButton{font-size:11px;font-weight:bold;padding:3px 9px;border-radius:9px;color:#1D4ED8;background:#DCE7FE;border:none}
QDialog#PrintDesigner QLabel#lblIdentity{font-weight:bold;color:#7B1113}
QDialog#PrintDesigner QLineEdit#edClonedFrom,QDialog#PrintDesigner QLineEdit#edClonedFrom *{background:#F3F4F6;color:#6B7280}
QDialog#PrintDesigner QLabel#lblPage{font-weight:bold;color:#6D28D9}
QDialog#PrintDesigner QLabel#lblRail{font-weight:bold;color:#6D28D9}
QDialog#PrintDesigner QLabel#lblCanvasNote{color:#6B7280}
QDialog#PrintDesigner QPlainTextEdit#edBody,QDialog#PrintDesigner QPlainTextEdit#edBody *{font-family:'DejaVu Sans Mono',monospace;font-size:12px}
QDialog#PrintDesigner QPlainTextEdit#edDsSql,QDialog#PrintDesigner QPlainTextEdit#edDsSql *{font-family:'DejaVu Sans Mono',monospace;font-size:12px}
QDialog#PrintDesigner QLabel#lblPrompts{font-weight:bold;color:#6D28D9}
QDialog#PrintDesigner QLabel#lblPromptFindings{color:#9F1239;font-size:11px}
QDialog#PrintDesigner QLabel#lblContext{background:#F4F8F5;color:#374151;padding:6px 10px;border-radius:4px;font-family:'DejaVu Sans Mono',monospace;font-size:11px}
QDialog#PrintDesigner QLabel#lblReadOnlyNote{background:#FDECEF;color:#9F1239;padding:6px 10px;border-radius:4px}
QDialog#NexTableMasterEntry QFrame#fGridDetail{background-color:skyblue}
QDialog#NexTableSetting QLabel#lblHint{color:#5c5c5c}
QDialog#NexTableSetting NexColumnOrderTable#tableColumns,QDialog#NexTableSetting NexColumnOrderTable#tableColumns QTableWidget{background:white}
QDialog#MenuWidgetEntry QLabel#visibleHint{color:#6b7280;font-size:12px}
QDialog#MenuWidgetEntry QLabel#fieldsHint{color:#6b7280;font-size:12px}
QDialog#canvasWindow{background:#f0f0f0;color:#1b1b1b}
QDialog#canvasWindow QWidget{font-size:11px}
QDialog#canvasWindow QMenuBar{min-height:0px;max-height:1000px;padding:0px 2px;spacing:0px;border:none;border-bottom:1px solid #c8c8c8;background:#f0f0f0}
QDialog#canvasWindow QMenuBar::item{height:20px;color:#1b1b1b;font-size:11px;margin:0px;border:none;padding:3px 8px;background:transparent}
QDialog#canvasWindow QMenuBar::item:selected{border:none;background:#e4e4e4;color:#1b1b1b}
QDialog#canvasWindow QMenuBar::item:pressed{border:none;background:#8b1d1d;color:#fff}
QDialog#canvasWindow QMenu{background:#fafafa;color:#1b1b1b;border:1px solid #a0a0a0;border-radius:0px;padding:2px;font-size:11px}
QDialog#canvasWindow QMenu::item{padding:3px 24px 3px 22px;color:#1b1b1b;background:transparent;border:none}
QDialog#canvasWindow QMenu::item:selected{background:#8b1d1d;color:#fff}
QDialog#canvasWindow QMenu::item:disabled{color:#9a9a9a;background:transparent}
QDialog#canvasWindow QMenu::separator{height:1px;background:#d4d4d4;margin:2px 4px}
QDialog#canvasWindow QMenu::indicator{width:12px;height:12px;left:6px}
QDialog#canvasWindow QWidget#topBar{background:#f0f0f0;border-bottom:1px solid #c8c8c8;min-height:28px;max-height:28px}
QDialog#canvasWindow QWidget#toolStrip{background:#f0f0f0;border-bottom:1px solid #a0a0a0;min-height:36px;max-height:36px}
QDialog#canvasWindow QLabel#toolLabel{color:#5f5f5f;padding:0 4px 0 2px}
QDialog#canvasWindow QFrame#toolDivider{color:#d4d4d4}
QDialog#canvasWindow QToolButton#toolButton{min-width:22px;min-height:22px;max-height:22px;padding:0 4px;border:1px solid transparent;background:transparent;color:#1b1b1b}
QDialog#canvasWindow QWidget#toolStrip QToolButton#toolButton{min-width:30px;min-height:30px;max-height:30px;padding:0 6px;font-family:'IBM Plex Mono','DejaVu Sans Mono',monospace;font-size:17px}
QDialog#canvasWindow QWidget#toolStrip QToolButton#toolButtonWord{min-width:30px;min-height:30px;max-height:30px;padding:0 6px;border:1px solid transparent;background:transparent;color:#1b1b1b;font-size:12px;font-weight:600}
QDialog#canvasWindow QToolButton#toolButton:hover,QDialog#canvasWindow QToolButton#toolButtonWord:hover{border-color:#c8c8c8;background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #ffffff, stop:1 #e6e6e6)}
QDialog#canvasWindow QToolButton#toolButton:pressed,QDialog#canvasWindow QToolButton#toolButtonWord:pressed{border-color:#a0a0a0;background:#dcdcdc}
QDialog#canvasWindow QToolButton#toolButton:checked,QDialog#canvasWindow QToolButton#toolButtonWord:checked{border-color:#a0a0a0;background:rgba(139,29,29,0.14)}
QDialog#canvasWindow QToolButton#toolButton:disabled,QDialog#canvasWindow QToolButton#toolButtonWord:disabled{color:#9a9a9a}
QDialog#canvasWindow QToolButton#toolButton::menu-indicator{image:none;width:0px}
QDialog#canvasWindow QWidget#toolStrip QComboBox{min-height:22px;max-height:24px;border:1px solid #c8c8c8;background:#fff;padding:0 2px}
QDialog#canvasWindow QLineEdit#nameInput{min-height:20px;max-height:20px;padding:0 4px;border:1px solid transparent;background:transparent;font-weight:600}
QDialog#canvasWindow QLineEdit#nameInput:hover{border-color:#c8c8c8;background:#fff}
QDialog#canvasWindow QLabel#metaLine{color:#5f5f5f}
QDialog#canvasWindow QLabel#badge{min-height:15px;max-height:15px;padding:0 4px;border:1px solid #c8c8c8;background:#e4e4e4;color:#5f5f5f;font-size:9px;font-weight:700}
QDialog#canvasWindow QLabel#badgeSystem{min-height:15px;max-height:15px;padding:0 4px;border:1px solid #b58585;background:#f6e9e9;color:#8b1d1d;font-size:9px;font-weight:700}
QDialog#canvasWindow QLabel#badgeDirty{min-height:15px;max-height:15px;padding:0 4px;border:1px solid #b58585;background:#e4e4e4;color:#8b1d1d;font-size:9px;font-weight:700}
QDialog#canvasWindow QPushButton#buttonPrimary{min-width:72px;min-height:20px;max-height:22px;padding:0 10px;border:1px solid #6d1616;background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #a02525, stop:1 #7c1717);color:#fff}
QDialog#canvasWindow QPushButton#buttonPrimary:disabled{border-color:#a0a0a0;background:#e4e4e4;color:#9a9a9a}
QDialog#canvasWindow QPushButton#button{min-width:72px;min-height:20px;max-height:22px;padding:0 10px;border:1px solid #a0a0a0;background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #fdfdfd, stop:1 #e8e8e8);color:#1b1b1b}
QDialog#canvasWindow QPushButton#button:hover{background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #ffffff, stop:1 #dcdcdc)}
QDialog#canvasWindow QPushButton#button:disabled{color:#9a9a9a;background:#e4e4e4}
QDialog#canvasWindow QTabWidget::pane{border:1px solid #c8c8c8;background:#fff;top:-1px}
QDialog#canvasWindow QTabBar::tab{padding:3px 10px;border:1px solid #c8c8c8;border-bottom:0;background:#e4e4e4;color:#5f5f5f}
QDialog#canvasWindow QTabBar::tab:selected{background:#fff;color:#1b1b1b;font-weight:600}
QDialog#canvasWindow QTreeWidget{background:#fff;border:0}
QDialog#canvasWindow QTreeWidget::item{height:20px}
QDialog#canvasWindow QTreeWidget::item:selected{background:#8b1d1d;color:#fff}
QDialog#canvasWindow QWidget#bindRow,QDialog#canvasWindow QWidget#searchRow{background:#f0f0f0}
QDialog#canvasWindow QWidget#statusBar{background:#f0f0f0;border-top:1px solid #a0a0a0;color:#5f5f5f;min-height:22px;max-height:22px}
QDialog#canvasWindow QLabel#statusCell,QDialog#canvasWindow QLabel#statusStrong{padding:0 8px;border:1px solid;border-color:#c8c8c8 #ffffff #ffffff #c8c8c8;background:rgba(255,255,255,0.5);color:#5f5f5f}
QDialog#canvasWindow QLabel#statusStrong{color:#1b1b1b}
QDialog#canvasWindow QToolButton#statusButton{padding:0 8px;border:1px solid transparent;background:transparent}
QDialog#canvasWindow QToolButton#statusButton:hover{border-color:#c8c8c8;background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #ffffff, stop:1 #e6e6e6)}
QDialog#canvasWindow QGraphicsView{background:#6e7377;border:0}
QDialog#canvasWindow QWidget#rulerCorner{background:#e4e4e4}
QDialog#canvasWindow QLabel#statusCell[nexTone="dirty"]{color:#8a6100}
QDialog#canvasWindow QScrollArea#canvasProperties QWidget#propPanel{background:#ffffff}
QDialog#canvasWindow QScrollArea#canvasProperties QLabel#panelHead{background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #f6f6f6, stop:1 #e2e2e2);border-bottom:1px solid #c8c8c8;padding:0 6px;min-height:20px;max-height:20px;font-size:10px;font-weight:700;color:#5f5f5f}
QDialog#canvasWindow QScrollArea#canvasProperties QPushButton#sectionHead{text-align:left;padding:0 6px;border:0;border-bottom:1px solid #c8c8c8;background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #f2f2f2, stop:1 #e2e2e2);font-weight:700;color:#1b1b1b;min-height:20px;max-height:20px}
QDialog#canvasWindow QScrollArea#canvasProperties QWidget#propRow{background:#ffffff;border-bottom:1px solid #ececec}
QDialog#canvasWindow QScrollArea#canvasProperties QWidget#propRowAlt{background:#fafafa;border-bottom:1px solid #ececec}
QDialog#canvasWindow QScrollArea#canvasProperties QLabel#propName{color:#1b1b1b;padding:0 6px;border-right:1px solid #c8c8c8}
QDialog#canvasWindow QScrollArea#canvasProperties QLabel#propNameWide{color:#5f5f5f;font-size:10px;padding:0}
QDialog#canvasWindow QScrollArea#canvasProperties QLineEdit,QDialog#canvasWindow QScrollArea#canvasProperties QComboBox{min-height:18px;max-height:18px;padding:0 3px;border:1px solid transparent;background:transparent}
QDialog#canvasWindow QScrollArea#canvasProperties QLineEdit:hover,QDialog#canvasWindow QScrollArea#canvasProperties QComboBox:hover{border-color:#c8c8c8;background:#fff}
QDialog#canvasWindow QScrollArea#canvasProperties QLineEdit:focus,QDialog#canvasWindow QScrollArea#canvasProperties QComboBox:focus{border-color:#8b1d1d;background:#fff}
QDialog#canvasWindow QScrollArea#canvasProperties QWidget#propRowWideBox QLineEdit,QDialog#canvasWindow QScrollArea#canvasProperties QWidget#propRowWideBox QComboBox{border-color:#c8c8c8;background:#fff}
QDialog#canvasWindow QScrollArea#canvasProperties QLineEdit[mono="true"]{font-family:'IBM Plex Mono','DejaVu Sans Mono',monospace;font-size:10px}
QDialog#canvasWindow QScrollArea#canvasProperties QLineEdit[mixed="true"],QDialog#canvasWindow QScrollArea#canvasProperties QComboBox[mixed="true"]{border:1px dashed #c8c8c8;color:#5f5f5f}
QDialog#canvasWindow QScrollArea#canvasProperties QPlainTextEdit{min-height:40px;padding:2px 3px;border:1px solid #c8c8c8;background:#fff;font-family:'IBM Plex Mono','DejaVu Sans Mono',monospace;font-size:10px}
QDialog#canvasWindow QScrollArea#canvasProperties QPlainTextEdit:focus{border-color:#8b1d1d}
QDialog#canvasWindow QScrollArea#canvasProperties QPushButton#fxButton{min-width:20px;max-width:20px;min-height:20px;max-height:20px;padding:0;border:1px solid #a0a0a0;background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #fdfdfd, stop:1 #e8e8e8);font-family:'IBM Plex Mono','DejaVu Sans Mono',monospace;font-style:italic;font-size:10px}
QDialog#canvasWindow QScrollArea#canvasProperties QPushButton#fxButton:hover{background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #ffffff, stop:1 #dcdcdc)}
QDialog#canvasWindow QScrollArea#canvasProperties QToolButton#toggle{min-width:22px;min-height:20px;max-height:20px;padding:0 4px;border:1px solid transparent;background:transparent;font-family:'IBM Plex Mono','DejaVu Sans Mono',monospace;font-size:12px}
QDialog#canvasWindow QScrollArea#canvasProperties QToolButton#toggle:hover{border-color:#c8c8c8;background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #ffffff, stop:1 #e6e6e6)}
QDialog#canvasWindow QScrollArea#canvasProperties QToolButton#toggle:checked{border-color:#a0a0a0;background:rgba(139,29,29,0.14)}
QDialog#canvasWindow QScrollArea#canvasProperties QToolButton#preset{min-height:20px;padding:0 4px;border:1px solid transparent;background:transparent}
QDialog#canvasWindow QScrollArea#canvasProperties QToolButton#preset:hover{border-color:#c8c8c8;background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #ffffff, stop:1 #e6e6e6)}
QDialog#canvasWindow QScrollArea#canvasProperties QToolButton#swatch{min-width:20px;max-width:20px;min-height:18px;max-height:18px;border:1px solid #c8c8c8}
QDialog#canvasWindow QScrollArea#canvasProperties QLabel#panelNote{color:#5f5f5f;font-size:10px;padding:3px 6px}
QDialog#canvasWindow QScrollArea#canvasProperties QLabel#issueLine{color:#8b1d1d;padding:3px 6px}
QDialog#canvasWindow QScrollArea#canvasProperties QLabel#emptyPanel{color:#5f5f5f;padding:8px}
QDialog#canvasWindow QScrollArea#canvasProperties QWidget#axisLevel{border-left:2px solid #c8c8c8;margin-left:8px}
QDialog#canvasWindow QFrame#problemsPanel{background:#fafafa;border:1px solid #a0a0a0}
QDialog#canvasWindow QFrame#problemsPanel QWidget#panelHead{background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #f2f2f2, stop:1 #e2e2e2);border-bottom:1px solid #c8c8c8}
QDialog#canvasWindow QFrame#problemsPanel QLabel#panelHeadTitle{font-size:10px;font-weight:700;color:#1b1b1b}
QDialog#canvasWindow QFrame#problemsPanel QToolButton{border:0;background:transparent}
QDialog#canvasWindow QFrame#problemsPanel QListWidget{background:#fff;border:0;font-size:11px}
QDialog#canvasWindow QFrame#problemsPanel QListWidget::item{padding:3px 6px;border-bottom:1px solid #ececec;color:#1b1b1b}
QDialog#canvasWindow QFrame#problemsPanel QListWidget::item:hover{background:#e4e4e4}
QDialog#canvasWindow QFrame#problemsPanel QListWidget::item:selected{background:#e4e4e4;color:#1b1b1b}
QDialog#canvasShortcuts,QWidget QDialog#canvasShortcuts,QDialog#canvasShortcuts QDialog{background:#fafafa}
QDialog#canvasShortcuts QLabel#group{font-size:10px;font-weight:700;color:#5f5f5f;padding-top:6px}
QDialog#canvasShortcuts QLabel#keys{font-family:'IBM Plex Mono','DejaVu Sans Mono',monospace;font-size:10px;border:1px solid #c8c8c8;background:#fff;padding:0 4px}
QDialog#designerPreview,QWidget QDialog#designerPreview,QDialog#designerPreview QDialog{background:#fafafa}
QDialog#designerPreview QWidget#dialogHead{background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #f6f6f6, stop:1 #e2e2e2);border-bottom:1px solid #c8c8c8}
QDialog#designerPreview QLabel#dialogTitle{font-weight:700}
QDialog#designerPreview QLabel#badge{min-height:15px;max-height:15px;padding:0 4px;border:1px solid #c8c8c8;background:#e4e4e4;color:#5f5f5f;font-size:9px;font-weight:700}
QDialog#designerPreview QLabel#issueLine{color:#8b1d1d;padding:3px 6px}
QDialog#designerPreview QLabel#emptyPanel{color:#5f5f5f;padding:8px}
QDialog#designerPreview QPushButton#buttonPrimary{min-width:72px;padding:2px 10px;border:1px solid #6d1616;color:#fff;background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #a02525, stop:1 #7c1717)}
QDialog#designerPreview QPushButton#buttonPrimary:disabled{border-color:#a0a0a0;background:#e4e4e4;color:#9a9a9a}
QDialog#PrintDesigner QLabel#lblBodyStatus[nexTone="good"]{color:#15803D}
QDialog#PrintDesigner QLabel#lblBodyStatus[nexTone="bad"]{color:#9F1239}
QDialog#PrintDesigner QLabel#lblDsLint[nexTone="good"]{color:#15803D}
QDialog#PrintDesigner QLabel#lblDsLint[nexTone="bad"]{color:#9F1239}
QDialog#PrintDesigner QLabel#chipPublished[nexTone="published"]{font-size:11px;font-weight:bold;padding:3px 9px;border-radius:9px;color:#15803D;background:#D6F0E0}
QDialog#PrintDesigner QLabel#chipPublished[nexTone="unpublished"]{font-size:11px;font-weight:bold;padding:3px 9px;border-radius:9px;color:#B45309;background:#FDF0DA}
QDialog#PrintDesigner QLabel#lblCanvasNote[nexTone="cleared"]{color:palette(window-text)}
QLabel#lblCompareVerdict[nexTone="same"]{color:#15803D}
QLabel#lblCompareVerdict[nexTone="differ"]{color:#B45309}
QPlainTextEdit#txtCompareSide,QPlainTextEdit#txtCompareSide *{font-family:'DejaVu Sans Mono',monospace;font-size:11px}
QWidget QPlainTextEdit#txtExpression,QWidget QPlainTextEdit#txtExpression *{font-family:'DejaVu Sans Mono','Noto Sans Mono',monospace;font-size:12px}
QWidget QLabel#lblTransformsCaption{color:#5f5f5f;font-size:11px}
QWidget QLabel#lblExpressionIssues{color:#B91C1C}
QWidget QLabel#lblExpressionHint{color:#5f5f5f;font-size:10px}
QWidget QPushButton#btnExpressionApply{background:#8b1d1d;color:#fff;border:1px solid #6e1616;padding:3px 14px}
QWidget QLabel#lblPreviewResult{font-family:'DejaVu Sans Mono',monospace;font-size:11px;padding:6px 8px;background:#F4F8F5;border:1px solid #c8c8c8}
QWidget QPdfView#pdfPreview,QWidget QPdfView#pdfPreview *{background-color:#6e7377}
QWidget QPlainTextEdit#txtPreview,QWidget QPlainTextEdit#txtPreview *{font-family:'DejaVu Sans Mono','Noto Sans Mono',monospace;font-size:12px}
QLabel#lblDocPreviewState{color:#6B7280}
QLabel#lblDocPreviewError{background-color:#FEF2F2;border:1px solid #FECACA;border-radius:6px;padding:8px;color:#991B1B}
QPdfView#pdfDocPreview,QPdfView#pdfDocPreview *{background-color:#E5E7EB}
QPlainTextEdit#txtDocPreview,QPlainTextEdit#txtDocPreview *{font-family:'DejaVu Sans Mono','Noto Sans Mono',monospace;font-size:12px}
QLabel#lblPrintQuestion{font-weight:600}
QLabel#lblPrintStatus{color:#6B7280}
QLabel#lblPrintFormatLine{color:#6B7280}
QLabel#lblPrintFormatTitle{font-weight:600}
QLabel#lblAssignRung{font-size:11px;font-weight:bold;padding:3px 9px;border-radius:9px;color:#1D4ED8;background:#DCE7FE}
QLabel#lblAssignDesignNote{color:#6B7280;font-size:11px}
QLabel#lblAssignProblem{background-color:#FEF2F2;border:1px solid #FECACA;border-radius:6px;padding:8px;color:#991B1B}
QPushButton#btnTemplateFilter{font-size:11px;font-weight:bold;padding:3px 9px;border-radius:9px;color:#1D4ED8;background:#DCE7FE;border:none}
QLabel#lblTemplatesTitle{font:22px;font-weight:bold;padding:4px;color:#111827}
QLabel#lblTemplatesSubtitle{color:#6B7280;padding-left:8px}
QLabel#lblTemplatesStatus{color:#6B7280}
QLabel#lblModuleAdminSubtitle{color:gray}
QLabel#settingsTitle{font:25px;font-weight:bold;padding:5px;color:#111827}
QLabel#settingsScopeChip{font:12px;font-weight:bold;padding:4px 8px;border:1px solid #b58900;border-radius:9px;color:#b58900}
QFrame#scopeBar{background:#FFFFFF;border:1px solid #E5E7EB}
QLabel#settingsFieldCaption{font-weight:bold;border:none;background:transparent}
QCheckBox#settingsChangedOnly{border:none}
QTreeWidget#settingsTree{background:#FFFFFF;border:1px solid #E5E7EB}
QTreeWidget#settingsTree::item{height:28px}
QTreeWidget#settingsTree::item:selected{background:{{primary}};color:{{on.primary}}}
QScrollArea#settingsScroll{background:transparent;border:none}
QScrollArea#settingsScroll > QWidget > QWidget{background:transparent}
QLabel#settingsHint{color:#6B7280;font-size:11px}
QLabel#settingsEmpty{color:#6B7280;padding:12px}
QFrame#settingGroup{background:#FFFFFF;border:1px solid #E5E7EB}
QLabel#settingGroupHead{background:#F3F4F6;color:#111827;font-weight:bold;font-size:12px;border:none;border-bottom:1px solid #E5E7EB}
QWidget#settingRow[nexTone="even"]{background:#FFFFFF;border:none}
QWidget#settingRow[nexTone="odd"]{background:#FAFAFA;border:none}
QLabel#settingName{font-weight:bold;color:#111827;background:transparent}
QLabel#settingName[nexTone="locked"]{color:#9CA3AF}
QLabel#settingDescription{color:#6B7280;font-size:11px;background:transparent}
QWidget#settingTextWrap,QWidget#settingTextWrap *{background:transparent}
QLabel#settingBadge{font-size:10px;font-weight:bold;padding:2px 7px;border-radius:8px;background:#FFFFFF}
QLabel#settingBadge[nexTone="locked"]{border:1px solid #E5E7EB;color:#9CA3AF}
QLabel#settingBadge[nexTone="here"]{border:1px solid {{primary}};color:{{primary}}}
QLabel#settingBadge[nexTone="from"]{border:1px solid #b58900;color:#b58900}
QLabel#settingBadge[nexTone="default"]{border:1px solid #E5E7EB;color:#6B7280}
QPushButton#settingReset,QPushButton#settingReset *{border:none;background:transparent;padding:0px;color:{{primary}};font-size:11px}
QDialog#AppThemeEntry{background-color:{{surface}}}
QDialog#AppThemeEntry QLabel#lblFormTitle{font-size:20px;font-weight:bold;color:{{text}}}
QDialog#AppThemeEntry Line#lineTitle,QDialog#AppThemeEntry Line#lineTitle *{color:{{border}}}
QDialog#AppThemeEntry QLabel[nexRole="sectionCap"]{color:{{primary}};font-weight:bold;font-size:12px}
QDialog#AppThemeEntry QLabel[nexRole="muted"]{color:{{text.muted}};font-size:12px}
QDialog#AppThemeEntry QLabel[nexRole="cap"]{color:{{text.muted}}}
QDialog#AppThemeEntry QLabel[nexRole="pill"]{background:{{surface.alt}};color:{{text.muted}};font-size:10px;font-weight:bold;padding:2px 10px;border-radius:9px}
QDialog#AppThemeEntry QLabel[nexRole="pill"][nexTone="primary"]{background:{{primary.soft}};color:{{primary}}}
QDialog#AppThemeEntry QLabel#lblTplPill{background:{{danger.bg}};color:{{danger}}}
QDialog#AppThemeEntry QLabel#lblChangedStrip[nexTone="warning"],QDialog#AppThemeEntry QLabel#lblTplWarn[nexTone="warning"]{background:{{warning.bg}};color:{{warning}};padding:8px 14px;border-radius:4px}
QDialog#AppThemeEntry QLabel#lblValidation[nexTone="danger"]{background:{{danger.bg}};color:{{danger}};padding:8px 14px;border-radius:4px}
QDialog#AppThemeEntry QLabel#lblValidation[nexTone="good"]{background:{{success.bg}};color:{{success}};padding:8px 14px;border-radius:4px;font-weight:600}
QDialog#AppThemeEntry QTabWidget#tabs::pane{border:none;border-top:1px solid {{border}}}
QDialog#AppThemeEntry QTabWidget#tabs QTabBar::tab{padding:7px 22px;margin-right:4px;border:1px solid {{border}};border-bottom:none;border-top-left-radius:4px;border-top-right-radius:4px;background:{{surface.alt}};color:{{text.muted}}}
QDialog#AppThemeEntry QTabWidget#tabs QTabBar::tab:selected{background:{{surface}};color:{{text}};font-weight:bold;border-top:3px solid {{primary}}}
QDialog#AppThemeEntry QTableWidget{border:1px solid {{border}};border-radius:4px;gridline-color:{{border}}}
QDialog#AppThemeEntry QTableWidget::item{padding:2px 6px}
QDialog#AppThemeEntry QPlainTextEdit#txtTemplate{border:1px solid {{border}};border-radius:4px;background:{{surface}};color:{{text}}}
QDialog#AppThemeEntry QWidget#previewCard{background:transparent}
QDialog#TillMastersEntry,QWidget QDialog#TillMastersEntry,QDialog#TillMastersEntry QDialog{background-color:{{surface.alt}}}
QDialog#TillMastersEntry QLabel[nexRole="title"]{font-size:22px;font-weight:bold;color:{{text}}}
QDialog#TillMastersEntry QLabel[nexRole="muted"]{color:{{text.muted}};font-size:12px}
QDialog#TillMastersEntry QLabel[nexRole="sectionCap"]{color:{{primary}};font-weight:bold;font-size:12px}
QDialog#TillMastersEntry QLabel[nexRole="formCap"]{color:{{primary}};font-weight:bold;font-size:12px;padding:6px 0 5px 0;border:0px solid {{border}};border-bottom-width:1px}
QDialog#TillMastersEntry QLabel[nexRole="cap"]{color:{{text.muted}};font-size:11px}
QDialog#TillMastersEntry QLabel[nexRole="pill"]{background:{{surface.alt}};color:{{text.muted}};font-size:11px;font-weight:bold;padding:2px 10px;border-radius:9px}
QDialog#TillMastersEntry QLabel[nexRole="pill"][nexTone="warning"]{background:{{warning.bg}};color:{{warning}}}
QDialog#TillMastersEntry QLabel[nexRole="pill"][nexTone="primary"]{background:{{primary.soft}};color:{{primary}}}
QDialog#TillMastersEntry QLabel[nexRole="pill"][nexTone="info"]{background:{{info.bg}};color:{{info}}}
QDialog#TillMastersEntry QLabel#lblCtrWarn[nexTone="warning"],QDialog#TillMastersEntry QLabel#lblSafeWarn[nexTone="warning"],QDialog#TillMastersEntry QLabel#lblRsnWarn[nexTone="warning"],QDialog#TillMastersEntry QLabel#lblDenWarn[nexTone="warning"]{background:{{warning.bg}};color:{{warning}};border:1px solid #F5D78E;border-radius:4px;padding:7px 12px}
QDialog#TillMastersEntry QFrame[nexRole="facts"]{background:#F8FAFC;border:1px solid {{border}};border-radius:6px}
QDialog#TillMastersEntry QFrame[nexRole="facts"] QLabel{background:transparent;border:none;color:{{text}}}
QDialog#TillMastersEntry QFrame[nexRole="facts"] QLabel[nexRole="cap"]{color:{{text.muted}}}
QDialog#TillMastersEntry QFrame[nexRole="facts"] QLabel[nexTone="danger"]{color:{{danger}}}
QDialog#TillMastersEntry QTabWidget#tabs::pane{background:{{surface}};border:1px solid {{border}};border-radius:6px;top:-1px}
QDialog#TillMastersEntry QTabWidget#tabs > QWidget,QDialog#TillMastersEntry QTabWidget#tabs QStackedWidget > QWidget{background:{{surface}}}
QDialog#TillMastersEntry QTabWidget#tabs QTabBar::tab{padding:8px 22px;margin-right:4px;border:1px solid {{border}};border-bottom:none;border-top-left-radius:6px;border-top-right-radius:6px;background:{{surface.alt}};color:{{text.muted}}}
QDialog#TillMastersEntry QTabWidget#tabs QTabBar::tab:selected{background:{{surface}};color:{{text}};font-weight:bold;border-top:3px solid {{primary}}}
QDialog#TillMastersEntry QListWidget#lstRsnCategories{border:none;background:{{surface}};font-family:"DejaVu Sans Mono", "Consolas", monospace;font-size:11px;outline:0}
QDialog#TillMastersEntry QListWidget#lstRsnCategories::item{border-radius:4px}
QDialog#TillMastersEntry QListWidget#lstRsnCategories::item:selected{background:{{table.free}};color:{{text}};border:1px solid #F5D78E}
QDialog#TillMastersEntry QTableWidget{border:1px solid #CBD0D7;gridline-color:#DCDFE4}
QDialog#TillMastersEntry QTableWidget#tblDenPreview{selection-background-color:transparent}
QDialog#TillOpenSessionDialog,QWidget QDialog#TillOpenSessionDialog,QDialog#TillOpenSessionDialog QDialog{background-color:{{surface.alt}}}
QDialog#TillOpenSessionDialog QFrame[nexRole="card"]{background:{{surface}};border:1px solid {{border}};border-radius:8px}
QDialog#TillOpenSessionDialog QFrame[nexRole="card"] QLabel,QDialog#TillOpenSessionDialog QFrame[nexRole="card"] QRadioButton{background:transparent}
QDialog#TillOpenSessionDialog QLabel[nexRole="dlgTitle"]{font-size:15px;font-weight:bold;color:{{text}}}
QDialog#TillOpenSessionDialog QLabel[nexRole="dlgSubTitle"]{font-size:14px;font-weight:bold;color:{{text}}}
QDialog#TillOpenSessionDialog QLabel[nexRole="strong"]{font-weight:bold;color:{{text}}}
QDialog#TillOpenSessionDialog QLabel[nexRole="muted"]{color:{{text.muted}};font-size:12px}
QDialog#TillOpenSessionDialog QLabel[nexRole="cap"]{color:{{text.muted}};font-size:11px}
QDialog#TillOpenSessionDialog QLabel[nexRole="code"]{color:{{text.muted}};font-family:"DejaVu Sans Mono", "Consolas", monospace;font-size:11px}
QDialog#TillOpenSessionDialog QLabel#lblMismatchCode[nexRole="code"]{color:{{warning}};font-weight:bold}
QDialog#TillOpenSessionDialog QLabel[nexRole="formCap"]{color:{{primary}};font-weight:bold;font-size:12px;padding:6px 0 5px 0;border:0px solid {{border}};border-bottom-width:1px}
QDialog#TillOpenSessionDialog QLabel[nexRole="pill"]{background:{{surface.alt}};color:{{text.muted}};font-size:11px;font-weight:bold;padding:3px 10px;border-radius:10px}
QDialog#TillOpenSessionDialog QLabel[nexRole="pill"][nexTone="primary"]{background:{{primary}};color:{{on.primary}}}
QDialog#TillOpenSessionDialog QLabel[nexRole="pill"][nexTone="info"]{background:{{info}};color:{{on.primary}}}
QDialog#TillOpenSessionDialog QLabel[nexRole="pill"][nexTone="warning"]{background:{{warning}};color:{{on.primary}};font-size:10px;padding:2px 8px}
QDialog#TillOpenSessionDialog QFrame[nexRole="facts"]{background:#F8FAFC;border:1px solid {{border}};border-radius:6px}
QDialog#TillOpenSessionDialog QFrame[nexRole="facts"] QLabel{background:transparent;border:none;color:{{text}}}
QDialog#TillOpenSessionDialog QFrame[nexRole="facts"] QLabel[nexRole="cap"]{color:{{text.muted}}}
QDialog#TillOpenSessionDialog QFrame#frameFacts QLabel[nexRole="cap"]{color:{{text.muted}};font-size:12px}
QDialog#TillOpenSessionDialog QFrame#frameFacts QLabel#valCounter,QDialog#TillOpenSessionDialog QFrame#frameFacts QLabel#valDate,QDialog#TillOpenSessionDialog QFrame#frameFacts QLabel#valCashier,QDialog#TillOpenSessionDialog QFrame#frameFacts QLabel#valSessionNo,QDialog#TillOpenSessionDialog QFrame#frameFacts QLabel#valDay{background:{{surface}};border:1px solid {{border}};border-radius:3px;padding:3px 8px}
QDialog#TillOpenSessionDialog QLabel[nexRole="figure"]{font-size:15px;font-weight:bold;color:{{text}}}
QDialog#TillOpenSessionDialog QLabel[nexRole="figure"][nexTone="danger"]{color:{{danger}}}
QDialog#TillOpenSessionDialog QLabel[nexRole="figure"][nexTone="warning"]{color:{{warning}}}
QDialog#TillOpenSessionDialog QLabel[nexRole="figure"][nexTone="success"]{color:{{success}}}
QDialog#TillOpenSessionDialog QLabel#valLiveGauge[nexTone="warning"]{color:#C2410C;font-weight:bold}
QDialog#TillOpenSessionDialog QFrame[nexRole="approval"]{background:#FFFBEB;border:1px solid #F5D78E;border-radius:6px}
QDialog#TillOpenSessionDialog QFrame[nexRole="approval"] QLabel{background:transparent;border:none}
QDialog#TillOpenSessionDialog QFrame[nexRole="approval"] QLabel#valMismatchAmount{color:{{danger}};font-weight:bold}
QDialog#TillOpenSessionDialog QFrame[nexRole="approval"] QLabel[nexRole="muted"]{color:#92400E;font-size:11px}
QDialog#TillOpenSessionDialog QLabel#lblWarn[nexTone="warning"]{color:{{warning}}}
QDialog#TillOpenSessionDialog QLabel#lblWarn[nexTone="danger"]{color:{{danger}};font-weight:bold}
QDialog#TillOpenSessionDialog QTableWidget{border:1px solid #CBD0D7;gridline-color:#DCDFE4;background:{{surface}}}
QDialog#TillOpenSessionDialog QTableWidget QSpinBox{border:1px solid {{border}};border-radius:3px;margin:2px 4px;background:{{surface}}}
QDialog#TillOpenSessionDialog QTableWidget QSpinBox:focus{border:2px solid {{primary}}}
QDialog#TillOpenSessionDialog QPushButton[nexRole="danger"]{background:{{surface}};color:{{danger}};border:1px solid {{danger}};border-radius:4px;padding:6px 18px;font-weight:bold}
QDialog#TillOpenSessionDialog QPushButton[nexRole="danger"]:disabled{color:#E3A3A8;border-color:#F1C9CC}
QDialog#TillOpenSessionDialog QPushButton#btnOpen,QDialog#TillOpenSessionDialog QPushButton#btnNotNow,QDialog#TillOpenSessionDialog QPushButton#btnResume{min-width:130px;padding:6px 18px;font-weight:bold}
QDialog#TillEndShiftDialog,QWidget QDialog#TillEndShiftDialog,QDialog#TillEndShiftDialog QDialog{background-color:{{surface.alt}}}
QDialog#TillEndShiftDialog QFrame[nexRole="card"]{background:{{surface}};border:1px solid {{border}};border-radius:8px}
QDialog#TillEndShiftDialog QFrame[nexRole="card"] QLabel{background:transparent}
QDialog#TillEndShiftDialog QLabel[nexRole="dlgTitle"]{font-size:15px;font-weight:bold;color:{{text}}}
QDialog#TillEndShiftDialog QLabel[nexRole="strong"]{font-weight:bold;color:{{text}}}
QDialog#TillEndShiftDialog QLabel[nexRole="muted"]{color:{{text.muted}};font-size:12px}
QDialog#TillEndShiftDialog QLabel[nexRole="cap"]{color:{{text.muted}};font-size:11px}
QDialog#TillEndShiftDialog QLabel[nexRole="code"]{color:{{text.muted}};font-family:"DejaVu Sans Mono", "Consolas", monospace;font-size:11px}
QDialog#TillEndShiftDialog QLabel[nexRole="formCap"]{color:{{primary}};font-weight:bold;font-size:12px;padding:6px 0 5px 0;border:0px solid {{border}};border-bottom-width:1px}
QDialog#TillEndShiftDialog QLabel[nexRole="figure"]{font-size:15px;font-weight:bold;color:{{text}}}
QDialog#TillEndShiftDialog QLabel[nexRole="hiddenFigure"]{background:{{border}};border-radius:3px;min-height:12px;max-height:12px}
QDialog#TillEndShiftDialog QLabel[nexRole="pill"]{background:{{surface.alt}};color:{{text.muted}};font-size:10px;font-weight:bold;padding:2px 8px;border-radius:9px}
QDialog#TillEndShiftDialog QLabel[nexRole="pill"][nexTone="success"]{background:{{success}};color:{{on.primary}}}
QDialog#TillEndShiftDialog QLabel[nexRole="pill"][nexTone="warning"]{background:#C2410C;color:{{on.primary}}}
QDialog#TillEndShiftDialog QLabel[nexRole="pill"][nexTone="danger"]{background:{{primary}};color:{{on.primary}}}
QDialog#TillEndShiftDialog QLabel[nexRole="step"]{border:1px solid {{border}};border-radius:12px;padding:6px 16px;font-weight:bold;background:{{surface.alt}};color:{{text.muted}}}
QDialog#TillEndShiftDialog QLabel[nexRole="step"][nexTone="done"]{background:{{success.bg}};border-color:{{success}};color:{{success}}}
QDialog#TillEndShiftDialog QLabel[nexRole="step"][nexTone="current"]{background:{{primary.softer}};border-color:{{primary}};color:{{primary}}}
QDialog#TillEndShiftDialog QFrame[nexRole="stepBand"]{background:#F0FDF4;border:1px solid #BBF7D0;border-radius:6px}
QDialog#TillEndShiftDialog QFrame[nexRole="facts"]{background:#F8FAFC;border:1px solid {{border}};border-radius:6px}
QDialog#TillEndShiftDialog QFrame[nexRole="facts"] QLabel{background:transparent;border:none}
QDialog#TillEndShiftDialog QFrame[nexRole="facts"] QLabel[nexRole="hiddenFigure"]{background:{{border}}}
QDialog#TillEndShiftDialog QFrame[nexRole="answer"]{background:{{surface}};border:1px solid {{border}};border-radius:6px}
QDialog#TillEndShiftDialog QFrame[nexRole="answer"] QLabel{background:transparent;border:none}
QDialog#TillEndShiftDialog QFrame[nexRole="answer"][nexTone="success"][nexState="on"]{background:#F0FDF4;border:2px solid {{success}}}
QDialog#TillEndShiftDialog QFrame[nexRole="answer"][nexTone="warning"][nexState="on"]{background:#FFF7ED;border:2px solid #C2410C}
QDialog#TillEndShiftDialog QFrame[nexRole="answer"][nexTone="danger"][nexState="on"]{background:#FDF2F2;border:2px solid {{primary}}}
QDialog#TillEndShiftDialog QFrame[nexRole="answer"][nexState="off"] QLabel{color:#9CA3AF}
QDialog#TillEndShiftDialog QFrame[nexRole="approval"]{background:#F0FDF4;border:1px solid #BBF7D0;border-radius:6px}
QDialog#TillEndShiftDialog QFrame[nexRole="approval"] QLabel{background:transparent;border:none}
QDialog#TillEndShiftDialog QTableWidget{border:1px solid #CBD0D7;gridline-color:#DCDFE4;background:{{surface}}}
QDialog#TillEndShiftDialog QTableWidget QSpinBox,QDialog#TillEndShiftDialog QTableWidget QDoubleSpinBox,QDialog#TillEndShiftDialog QTableWidget QLineEdit{border:1px solid {{border}};border-radius:3px;margin:2px 4px;background:{{surface}}}
QDialog#TillEndShiftDialog QTableWidget QSpinBox:focus,QDialog#TillEndShiftDialog QTableWidget QDoubleSpinBox:focus,QDialog#TillEndShiftDialog QTableWidget QLineEdit:focus{border:2px solid {{primary}}}
QDialog#TillEndShiftDialog QPushButton#btnSubmit,QDialog#TillEndShiftDialog QPushButton#btnBack,QDialog#TillEndShiftDialog QPushButton#btnCloseSession{min-width:130px;padding:6px 18px;font-weight:bold}
QDialog#TillEndShiftDialog QTableWidget:disabled,QDialog#TillEndShiftDialog QTableWidget::item:disabled{color:#9CA3AF}
QDialog#TillEndShiftDialog QTableWidget#tblNotes QHeaderView::section:disabled,QDialog#TillEndShiftDialog QTableWidget#tblCoins QHeaderView::section:disabled{color:#9CA3AF}
QDialog#TillEndShiftDialog QTableWidget QSpinBox:disabled,QDialog#TillEndShiftDialog QTableWidget QDoubleSpinBox:disabled{background:{{surface.alt}}}
QDialog#TillOpenSessionDialog QPushButton#btnEndShift{min-width:110px;padding:6px 14px;font-weight:bold}
QDialog#TillCashMovementDialog,QWidget QDialog#TillCashMovementDialog,QDialog#TillCashMovementDialog QDialog{background-color:{{surface.alt}}}
QDialog#TillCashMovementDialog QFrame[nexRole="card"]{background:{{surface}};border:1px solid {{border}};border-radius:8px}
QDialog#TillCashMovementDialog QFrame[nexRole="card"] QLabel{background:transparent}
QDialog#TillCashMovementDialog QLabel[nexRole="dlgTitle"]{font-size:16px;font-weight:bold;color:{{text}}}
QDialog#TillCashMovementDialog QLabel[nexRole="muted"]{color:{{text.muted}};font-size:12px}
QDialog#TillCashMovementDialog QLabel[nexRole="cap"]{color:{{text.muted}};font-size:12px}
QDialog#TillCashMovementDialog QLabel[nexRole="sectionCap"]{color:{{text.muted}};font-size:11px;font-weight:bold;letter-spacing:0.5px}
QDialog#TillCashMovementDialog QLabel[nexRole="figure"]{font-size:26px;font-weight:bold;color:{{text}}}
QDialog#TillCashMovementDialog QLabel[nexRole="pill"]{background:{{surface.alt}};color:{{text.muted}};font-size:11px;font-weight:bold;padding:4px 12px;border-radius:11px}
QDialog#TillCashMovementDialog QLabel[nexRole="pill"][nexTone="success"]{background:#0F766E;color:{{on.primary}}}
QDialog#TillCashMovementDialog QLabel[nexRole="pill"][nexTone="info"]{background:{{info}};color:{{on.primary}}}
QDialog#TillCashMovementDialog QFrame[nexRole="facts"]{background:#F8FAFC;border:1px solid {{border}};border-radius:8px}
QDialog#TillCashMovementDialog QFrame[nexRole="facts"] QLabel{background:transparent;border:none}
QDialog#TillCashMovementDialog QFrame[nexRole="facts"] QFrame#lineSummary{border:none;border-top:1px solid {{border}};max-height:1px}
QDialog#TillCashMovementDialog QFrame#lineFoot{border:none;border-top:1px solid {{border}};max-height:1px}
QDialog#TillCashMovementDialog QPushButton[nexRole="mode"]{min-height:44px;padding:6px 14px;text-align:left;font-weight:bold}
QDialog#TillCashMovementDialog QLabel#lblWarn[nexTone="warning"]{color:{{warning}}}
QDialog#TillCashMovementDialog QTableWidget{border:1px solid #CBD0D7;gridline-color:#DCDFE4;background:{{surface}}}
QDialog#TillCashMovementDialog QTableWidget QSpinBox{border:1px solid {{border}};border-radius:3px;margin:2px 4px;background:{{surface}}}
QDialog#TillCashMovementDialog QTableWidget QSpinBox:focus{border:2px solid {{primary}}}
QDialog#TillCashMovementDialog QPushButton#btnPost,QDialog#TillCashMovementDialog QPushButton#btnEsc{padding:7px 18px;font-weight:bold}
QDialog#TillOpenSessionDialog QPushButton#btnCashMovement{min-width:120px;padding:6px 14px;font-weight:bold}
QDialog#TillSessionCockpit,QWidget QDialog#TillSessionCockpit,QDialog#TillSessionCockpit QDialog{background-color:{{surface.alt}}}
QDialog#TillSessionCockpit QFrame[nexRole="card"]{background:{{surface}};border:1px solid {{border}};border-radius:8px}
QDialog#TillSessionCockpit QFrame[nexRole="card"] QLabel{background:transparent}
QDialog#TillSessionCockpit QLabel[nexRole="title"]{font-size:20px;font-weight:bold;color:{{text}}}
QDialog#TillSessionCockpit QLabel[nexRole="muted"]{color:{{text.muted}};font-size:12px}
QDialog#TillSessionCockpit QLabel[nexRole="cap"]{color:{{text.muted}};font-size:11px}
QDialog#TillSessionCockpit QLabel[nexRole="code"]{color:{{text.muted}};font-family:"DejaVu Sans Mono", "Consolas", monospace;font-size:11px}
QDialog#TillSessionCockpit QLabel[nexRole="formCap"]{color:{{primary}};font-weight:bold;font-size:12px;padding:6px 0 5px 0;border:0px solid {{border}};border-bottom-width:1px}
QDialog#TillSessionCockpit QLabel[nexRole="pill"]{background:{{surface.alt}};color:{{text.muted}};font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px}
QDialog#TillSessionCockpit QLabel[nexRole="pill"][nexTone="danger"]{background:{{primary}};color:{{on.primary}}}
QDialog#TillSessionCockpit QLabel[nexRole="pill"][nexTone="success"]{background:{{success}};color:{{on.primary}}}
QDialog#TillSessionCockpit QLabel[nexRole="pill"][nexTone="warning"]{background:#C2410C;color:{{on.primary}};font-size:10px;padding:2px 8px}
QDialog#TillSessionCockpit QLabel[nexRole="pill"][nexTone="info"]{background:{{info}};color:{{on.primary}}}
QDialog#TillSessionCockpit QFrame[nexRole="facts"]{background:#F8FAFC;border:1px solid {{border}};border-radius:6px}
QDialog#TillSessionCockpit QFrame[nexRole="facts"] QLabel{background:transparent;border:none}
QDialog#TillSessionCockpit QFrame[nexRole="facts"] QLabel[nexRole="factValue"]{background:{{surface}};border:1px solid {{border}};border-radius:3px;padding:3px 8px;color:{{text}}}
QDialog#TillSessionCockpit QFrame[nexRole="tile"]{background:#F8FAFC;border:1px solid {{border}};border-radius:6px;min-width:76px}
QDialog#TillSessionCockpit QFrame[nexRole="tile"] QLabel{background:transparent;border:none}
QDialog#TillSessionCockpit QLabel[nexRole="figure"]{font-size:15px;font-weight:bold;color:{{text}}}
QDialog#TillSessionCockpit QLabel[nexRole="figure"][nexTone="warning"]{color:#C2410C}
QDialog#TillSessionCockpit QFrame[nexRole="approval"]{background:#FFFBEB;border:1px solid #F5D78E;border-radius:6px}
QDialog#TillSessionCockpit QFrame[nexRole="approval"] QLabel{background:transparent;border:none}
QDialog#TillSessionCockpit QFrame[nexRole="approval"] QLabel#lblApprovalCode{color:{{warning}};font-weight:bold}
QDialog#TillSessionCockpit QFrame[nexRole="approval"] QLabel#valApprovalAmount{color:{{danger}};font-weight:bold}
QDialog#TillSessionCockpit QFrame[nexRole="approval"] QLabel[nexRole="muted"]{color:#92400E;font-size:11px}
QDialog#TillSessionCockpit QTableWidget{border:1px solid #CBD0D7;gridline-color:#DCDFE4;background:{{surface}}}
QDialog#TillSessionCockpit QTabWidget#tabsDocs::pane{border:none;border-top:1px solid {{border}}}
QDialog#TillSessionCockpit QTabWidget#tabsDocs QTabBar::tab{padding:6px 16px;border:none;background:transparent;color:{{text.muted}}}
QDialog#TillSessionCockpit QTabWidget#tabsDocs QTabBar::tab:selected{color:{{primary}};font-weight:bold;border-bottom:2px solid {{primary}}}
QDialog#TillSessionCockpit QPushButton[nexRole="accent"]{color:#6D28D9;border:1px solid #A78BFA;background:{{surface}}}
QDialog#TillSessionCockpit QPushButton[nexRole="danger"]{color:{{danger}};border:1px solid {{danger}};background:{{surface}}}
QDialog#TillSessionCockpit QPushButton[nexRole="accent"]:disabled{color:#C4B5FD;border-color:#DDD6FE}
QDialog#TillSessionCockpit QPushButton[nexRole="danger"]:disabled{color:#E3A3A8;border-color:#F1C9CC}
QDialog#TillSessionCockpit QPushButton{min-width:96px;padding:6px 14px;font-weight:bold}
QDialog#TillBusinessDayEntry,QWidget QDialog#TillBusinessDayEntry,QDialog#TillBusinessDayEntry QDialog{background-color:{{surface.alt}}}
QDialog#TillBusinessDayEntry QFrame[nexRole="card"]{background:{{surface}};border:1px solid {{border}};border-radius:8px}
QDialog#TillBusinessDayEntry QFrame[nexRole="card"] QLabel{background:transparent}
QDialog#TillBusinessDayEntry QLabel[nexRole="title"]{font-size:20px;font-weight:bold;color:{{text}}}
QDialog#TillBusinessDayEntry QLabel[nexRole="muted"]{color:{{text.muted}};font-size:12px}
QDialog#TillBusinessDayEntry QLabel[nexRole="strong"]{font-weight:bold;color:{{text}}}
QDialog#TillBusinessDayEntry QLabel[nexRole="cap"]{color:{{text.muted}};font-size:11px}
QDialog#TillBusinessDayEntry QLabel[nexRole="code"]{color:{{text.muted}};font-family:"DejaVu Sans Mono", "Consolas", monospace;font-size:11px}
QDialog#TillBusinessDayEntry QLabel[nexRole="formCap"]{color:{{primary}};font-weight:bold;font-size:12px;padding:6px 0 5px 0;border:0px solid {{border}};border-bottom-width:1px}
QDialog#TillBusinessDayEntry QLabel[nexRole="pill"]{background:{{surface.alt}};color:{{text.muted}};font-size:10px;font-weight:bold;padding:3px 10px;border-radius:9px}
QDialog#TillBusinessDayEntry QLabel[nexRole="pill"][nexTone="info"]{background:{{info}};color:{{on.primary}}}
QDialog#TillBusinessDayEntry QLabel[nexRole="pill"][nexTone="success"],QDialog#TillBusinessDayEntry QLabel[nexRole="pill"][nexTone="green"]{background:{{success}};color:{{on.primary}}}
QDialog#TillBusinessDayEntry QLabel[nexRole="pill"][nexTone="warning"],QDialog#TillBusinessDayEntry QLabel[nexRole="pill"][nexTone="amber"]{background:#C2410C;color:{{on.primary}}}
QDialog#TillBusinessDayEntry QLabel[nexRole="pill"][nexTone="danger"],QDialog#TillBusinessDayEntry QLabel[nexRole="pill"][nexTone="red"]{background:{{danger}};color:{{on.primary}}}
QDialog#TillBusinessDayEntry QLabel[nexRole="pill"][nexTone="grey"]{background:#9CA3AF;color:{{on.primary}}}
QDialog#TillBusinessDayEntry QFrame[nexRole="facts"]{background:#F8FAFC;border:1px solid {{border}};border-radius:6px}
QDialog#TillBusinessDayEntry QFrame[nexRole="facts"] QLabel{background:transparent;border:none}
QDialog#TillBusinessDayEntry QFrame[nexRole="facts"] QLabel[nexRole="factValue"]{background:{{surface}};border:1px solid {{border}};border-radius:3px;padding:3px 8px;color:{{text}}}
QDialog#TillBusinessDayEntry QFrame[nexRole="check"]{background:{{surface}};border:1px solid {{border}};border-radius:6px}
QDialog#TillBusinessDayEntry QFrame[nexRole="check"][nexTone="amber"]{background:#FFF7ED;border-color:#FBD5B5}
QDialog#TillBusinessDayEntry QFrame[nexRole="check"][nexTone="red"]{background:#FEF2F2;border-color:#FECACA}
QDialog#TillBusinessDayEntry QFrame[nexRole="check"][nexTone="info"]{background:{{info.bg}};border-color:#BFDBFE}
QDialog#TillBusinessDayEntry QFrame[nexRole="check"][nexTone="grey"]{background:#F9FAFB}
QDialog#TillBusinessDayEntry QFrame[nexRole="check"] QLabel{background:transparent;border:none}
QDialog#TillBusinessDayEntry QFrame[nexRole="check"] QLabel[nexRole="pill"]{padding:3px 4px}
QDialog#TillBusinessDayEntry QPushButton[nexRole="checkAction"]{color:#C2410C;border:1px solid #C2410C;background:{{surface}};min-width:130px;padding:5px 12px;font-weight:bold}
QDialog#TillBusinessDayEntry QFrame[nexTone="red"] QPushButton[nexRole="checkAction"]{color:{{danger}};border-color:{{danger}}}
QDialog#TillBusinessDayEntry QPushButton[nexRole="checkAction"]:disabled{color:#F2B78F;border-color:#FBD5B5}
QDialog#TillBusinessDayEntry QFrame[nexRole="numbers"]{background:#F8FAFC;border:1px solid {{border}};border-radius:6px}
QDialog#TillBusinessDayEntry QFrame[nexRole="numbers"] QLabel{background:transparent;border:none}
QDialog#TillBusinessDayEntry QLabel[nexRole="numSection"]{color:{{primary}};font-weight:bold;font-size:11px;padding-top:8px}
QDialog#TillBusinessDayEntry QLabel[nexRole="numName"]{color:{{text.muted}}}
QDialog#TillBusinessDayEntry QLabel[nexRole="numValue"]{color:{{text}};font-weight:bold}
QDialog#TillBusinessDayEntry QLabel[nexRole="numValue"][nexTone="danger"]{color:{{danger}}}
QDialog#TillBusinessDayEntry QLabel[nexRole="numValue"][nexTone="success"]{color:{{success}}}
QDialog#TillBusinessDayEntry QLabel[nexRole="numValue"][nexTone="warning"]{color:#C2410C}
QDialog#TillBusinessDayEntry QFrame[nexRole="approval"]{background:#FFFBEB;border:1px solid #F5D78E;border-radius:6px}
QDialog#TillBusinessDayEntry QFrame[nexRole="approval"][nexTone="success"]{background:#F0FDF4;border-color:#BBF7D0}
QDialog#TillBusinessDayEntry QFrame[nexRole="approval"][nexTone="danger"]{background:#FEF2F2;border-color:#FECACA}
QDialog#TillBusinessDayEntry QFrame[nexRole="approval"] QLabel{background:transparent;border:none}
QDialog#TillBusinessDayEntry QPushButton[nexRole="warn"]{color:#C2410C;border:1px solid #C2410C;background:{{surface}}}
QDialog#TillBusinessDayEntry QPushButton[nexRole="warn"]:disabled{color:#F2B78F;border-color:#FBD5B5}
QDialog#TillBusinessDayEntry QPushButton{min-width:110px;padding:6px 14px;font-weight:bold}
QDialog#TillBusinessDayEntry QTabWidget#tabsMain::pane{border:none;border-top:1px solid {{border}}}
QDialog#TillBusinessDayEntry QTabWidget#tabsMain QTabBar::tab{padding:6px 16px;border:none;background:transparent;color:{{text.muted}}}
QDialog#TillBusinessDayEntry QTabWidget#tabsMain QTabBar::tab:selected{color:{{primary}};font-weight:bold;border-bottom:2px solid {{primary}}}
QDialog#TillSafeOffice,QWidget QDialog#TillSafeOffice,QDialog#TillSafeOffice QDialog{background-color:{{surface.alt}}}
QDialog#TillSafeOffice QFrame[nexRole="card"]{background:{{surface}};border:1px solid {{border}};border-radius:8px}
QDialog#TillSafeOffice QFrame[nexRole="card"] QLabel{background:transparent}
QDialog#TillSafeOffice QLabel[nexRole="title"]{font-size:20px;font-weight:bold;color:{{text}}}
QDialog#TillSafeOffice QLabel[nexRole="muted"]{color:{{text.muted}};font-size:12px}
QDialog#TillSafeOffice QLabel[nexRole="strong"]{font-weight:bold;color:{{text}}}
QDialog#TillSafeOffice QLabel[nexRole="cap"]{color:{{text.muted}};font-size:11px}
QDialog#TillSafeOffice QLabel[nexRole="code"]{color:{{text.muted}};font-family:"DejaVu Sans Mono", "Consolas", monospace;font-size:11px}
QDialog#TillSafeOffice QLabel[nexRole="formCap"]{color:{{primary}};font-weight:bold;font-size:12px;padding:6px 0 5px 0;border:0px solid {{border}};border-bottom-width:1px}
QDialog#TillSafeOffice QLabel[nexRole="pill"]{background:{{surface.alt}};color:{{text.muted}};font-size:10px;font-weight:bold;padding:3px 10px;border-radius:9px}
QDialog#TillSafeOffice QLabel[nexRole="pill"][nexTone="info"]{background:{{info}};color:{{on.primary}}}
QDialog#TillSafeOffice QLabel[nexRole="pill"][nexTone="success"],QDialog#TillSafeOffice QLabel[nexRole="pill"][nexTone="green"]{background:{{success}};color:{{on.primary}}}
QDialog#TillSafeOffice QLabel[nexRole="pill"][nexTone="warning"],QDialog#TillSafeOffice QLabel[nexRole="pill"][nexTone="amber"]{background:#C2410C;color:{{on.primary}}}
QDialog#TillSafeOffice QLabel[nexRole="pill"][nexTone="danger"],QDialog#TillSafeOffice QLabel[nexRole="pill"][nexTone="red"]{background:{{danger}};color:{{on.primary}}}
QDialog#TillSafeOffice QLabel[nexRole="pill"][nexTone="grey"]{background:#9CA3AF;color:{{on.primary}}}
QDialog#TillSafeOffice QFrame[nexRole="facts"]{background:#F8FAFC;border:1px solid {{border}};border-radius:6px}
QDialog#TillSafeOffice QFrame[nexRole="facts"] QLabel{background:transparent;border:none}
QDialog#TillSafeOffice QFrame[nexRole="facts"] QLabel[nexRole="factValue"]{background:{{surface}};border:1px solid {{border}};border-radius:3px;padding:3px 8px;color:{{text}}}
QDialog#TillSafeOffice QFrame[nexRole="check"]{background:{{surface}};border:1px solid {{border}};border-radius:6px}
QDialog#TillSafeOffice QFrame[nexRole="check"][nexTone="amber"]{background:#FFF7ED;border-color:#FBD5B5}
QDialog#TillSafeOffice QFrame[nexRole="check"][nexTone="red"]{background:#FEF2F2;border-color:#FECACA}
QDialog#TillSafeOffice QFrame[nexRole="check"][nexTone="info"]{background:{{info.bg}};border-color:#BFDBFE}
QDialog#TillSafeOffice QFrame[nexRole="check"][nexTone="grey"]{background:#F9FAFB}
QDialog#TillSafeOffice QFrame[nexRole="check"] QLabel{background:transparent;border:none}
QDialog#TillSafeOffice QFrame[nexRole="check"] QLabel[nexRole="pill"]{padding:3px 4px}
QDialog#TillSafeOffice QPushButton[nexRole="checkAction"]{color:#C2410C;border:1px solid #C2410C;background:{{surface}};min-width:130px;padding:5px 12px;font-weight:bold}
QDialog#TillSafeOffice QFrame[nexTone="red"] QPushButton[nexRole="checkAction"]{color:{{danger}};border-color:{{danger}}}
QDialog#TillSafeOffice QPushButton[nexRole="checkAction"]:disabled{color:#F2B78F;border-color:#FBD5B5}
QDialog#TillSafeOffice QFrame[nexRole="numbers"]{background:#F8FAFC;border:1px solid {{border}};border-radius:6px}
QDialog#TillSafeOffice QFrame[nexRole="numbers"] QLabel{background:transparent;border:none}
QDialog#TillSafeOffice QLabel[nexRole="numSection"]{color:{{primary}};font-weight:bold;font-size:11px;padding-top:8px}
QDialog#TillSafeOffice QLabel[nexRole="numName"]{color:{{text.muted}}}
QDialog#TillSafeOffice QLabel[nexRole="numValue"]{color:{{text}};font-weight:bold}
QDialog#TillSafeOffice QLabel[nexRole="numValue"][nexTone="danger"]{color:{{danger}}}
QDialog#TillSafeOffice QLabel[nexRole="numValue"][nexTone="success"]{color:{{success}}}
QDialog#TillSafeOffice QLabel[nexRole="numValue"][nexTone="warning"]{color:#C2410C}
QDialog#TillSafeOffice QFrame[nexRole="approval"]{background:#FFFBEB;border:1px solid #F5D78E;border-radius:6px}
QDialog#TillSafeOffice QFrame[nexRole="approval"][nexTone="success"]{background:#F0FDF4;border-color:#BBF7D0}
QDialog#TillSafeOffice QFrame[nexRole="approval"][nexTone="danger"]{background:#FEF2F2;border-color:#FECACA}
QDialog#TillSafeOffice QFrame[nexRole="approval"] QLabel{background:transparent;border:none}
QDialog#TillSafeOffice QPushButton[nexRole="warn"]{color:#C2410C;border:1px solid #C2410C;background:{{surface}}}
QDialog#TillSafeOffice QPushButton[nexRole="warn"]:disabled{color:#F2B78F;border-color:#FBD5B5}
QDialog#TillSafeOffice QPushButton{min-width:110px;padding:6px 14px;font-weight:bold}
QDialog#TillSafeOffice QTabWidget#tabsLeft::pane,QDialog#TillSafeOffice QTabWidget#tabsRight::pane{border:none;border-top:1px solid {{border}}}
QDialog#TillSafeOffice QTabWidget#tabsLeft QTabBar::tab,QDialog#TillSafeOffice QTabWidget#tabsRight QTabBar::tab{padding:6px 16px;border:none;background:transparent;color:{{text.muted}}}
QDialog#TillSafeOffice QTabWidget#tabsLeft QTabBar::tab:selected,QDialog#TillSafeOffice QTabWidget#tabsRight QTabBar::tab:selected{color:{{primary}};font-weight:bold;border-bottom:2px solid {{primary}}}
QDialog#TillSafeOffice QLabel[nexRole="strong"][nexTone="success"]{color:{{success}}}
QDialog#TillSafeOffice QLabel[nexRole="strong"][nexTone="warning"]{color:#C2410C}
QDialog#TillSafeOffice QLabel[nexRole="factValue"][nexTone="danger"]{color:{{danger}};font-weight:bold}
QDialog#TillApprovalSetupEntry,QWidget QDialog#TillApprovalSetupEntry,QDialog#TillApprovalSetupEntry QDialog{background-color:{{surface.alt}}}
QDialog#TillApprovalSetupEntry QLabel[nexRole="title"]{font-size:22px;font-weight:bold;color:{{text}}}
QDialog#TillApprovalSetupEntry QLabel[nexRole="muted"]{color:{{text.muted}};font-size:12px}
QDialog#TillApprovalSetupEntry QLabel[nexRole="sectionCap"]{color:{{primary}};font-weight:bold;font-size:12px}
QDialog#TillApprovalSetupEntry QLabel[nexRole="code"]{color:{{text.muted}};font-family:"DejaVu Sans Mono", "Consolas", monospace;font-size:11px}
QDialog#TillApprovalSetupEntry QLabel[nexRole="pill"]{background:{{surface.alt}};color:{{text.muted}};font-size:10px;font-weight:bold;padding:2px 9px;border-radius:9px}
QDialog#TillApprovalSetupEntry QLabel[nexRole="pill"][nexTone="info"]{background:{{info.bg}};color:{{info}}}
QDialog#TillApprovalSetupEntry QLabel[nexRole="pill"][nexTone="branch"]{background:#EDE9FE;color:#6D28D9}
QDialog#TillApprovalSetupEntry QLabel[nexRole="pill"][nexTone="warning"]{background:#C2410C;color:{{on.primary}}}
QDialog#TillApprovalSetupEntry QFrame[nexRole="layer"]{background:{{surface}};border:1px solid {{border}};border-radius:6px}
QDialog#TillApprovalSetupEntry QFrame[nexRole="layer"][nexTone="effective"]{border:2px solid #7C3AED;background:#FAF5FF}
QDialog#TillApprovalSetupEntry QFrame[nexRole="layer"] QLabel{background:transparent;border:none}
QDialog#TillApprovalSetupEntry QLabel[nexRole="layerMark"]{color:#6D28D9;font-size:10px;font-weight:bold}
QDialog#TillApprovalSetupEntry QLabel#lblRuleWarn{background:{{warning.bg}};color:{{warning}};border:1px solid #F5D78E;border-radius:4px;padding:7px 12px}
QDialog#TillApprovalSetupEntry QFrame[nexRole="approval"]{background:#FFFBEB;border:1px solid #F5D78E;border-radius:6px}
QDialog#TillApprovalSetupEntry QFrame[nexRole="approval"] QLabel{background:transparent;border:none}
QDialog#TillApprovalSetupEntry QTableWidget{border:1px solid #CBD0D7;gridline-color:#DCDFE4;background:{{surface}}}
QDialog#TillApprovalSetupEntry QTabWidget#tabs::pane{background:{{surface}};border:1px solid {{border}};border-radius:6px;top:-1px}
QDialog#TillApprovalSetupEntry QTabWidget#tabs > QWidget,QDialog#TillApprovalSetupEntry QTabWidget#tabs QStackedWidget > QWidget{background:{{surface}}}
QDialog#TillApprovalSetupEntry QTabWidget#tabs QTabBar::tab{padding:8px 22px;margin-right:4px;border:1px solid {{border}};border-bottom:none;border-top-left-radius:6px;border-top-right-radius:6px;background:{{surface.alt}};color:{{text.muted}}}
QDialog#TillApprovalSetupEntry QTabWidget#tabs QTabBar::tab:selected{background:{{surface}};color:{{text}};font-weight:bold;border-top:3px solid {{primary}}}
QDialog#TillApprovalSetupEntry QPushButton[nexRole="danger"]{color:{{danger}};border:1px solid {{danger}};background:{{surface}}}
QDialog#TillApprovalSetupEntry QPushButton[nexRole="danger"]:disabled{color:#E3A3A8;border-color:#F1C9CC}
QDialog#ExpenseVoucherEntry,QWidget QDialog#ExpenseVoucherEntry,QDialog#ExpenseVoucherEntry QDialog{background-color:{{surface.alt}}}
QDialog#ExpenseVoucherEntry QFrame[nexRole="card"]{background:{{surface}};border:1px solid {{border}};border-radius:8px}
QDialog#ExpenseVoucherEntry QFrame[nexRole="card"] QLabel{background:transparent}
QDialog#ExpenseVoucherEntry QLabel[nexRole="title"]{font-size:20px;font-weight:bold;color:{{text}}}
QDialog#ExpenseVoucherEntry QLabel[nexRole="muted"]{color:{{text.muted}};font-size:12px}
QDialog#ExpenseVoucherEntry QLabel[nexRole="strong"]{font-weight:bold;color:{{text}}}
QDialog#ExpenseVoucherEntry QLabel[nexRole="strong"][nexTone="success"]{color:{{success}}}
QDialog#ExpenseVoucherEntry QLabel[nexRole="strong"][nexTone="danger"]{color:{{danger}}}
QDialog#ExpenseVoucherEntry QLabel[nexRole="cap"]{color:{{text.muted}};font-size:12px}
QDialog#ExpenseVoucherEntry QLabel[nexRole="code"]{color:{{text.muted}};font-family:"DejaVu Sans Mono", "Consolas", monospace;font-size:11px}
QDialog#ExpenseVoucherEntry QLabel[nexRole="formCap"]{color:{{primary}};font-weight:bold;font-size:12px;padding:6px 0 5px 0;border:0px solid {{border}};border-bottom-width:1px}
QDialog#ExpenseVoucherEntry QLabel[nexRole="figure"]{font-size:15px;font-weight:bold;color:{{text}}}
QDialog#ExpenseVoucherEntry QLabel[nexRole="figure"][nexTone="success"]{color:{{success}}}
QDialog#ExpenseVoucherEntry QLabel[nexRole="figure"][nexTone="danger"]{color:{{danger}}}
QDialog#ExpenseVoucherEntry QLabel[nexRole="pill"]{background:{{surface.alt}};color:{{text.muted}};font-size:10px;font-weight:bold;padding:3px 10px;border-radius:9px}
QDialog#ExpenseVoucherEntry QLabel[nexRole="pill"][nexTone="warning"]{background:#FEF3C7;color:#B45309}
QDialog#ExpenseVoucherEntry QLabel[nexRole="pill"][nexTone="success"]{background:{{success.bg}};color:{{success}}}
QDialog#ExpenseVoucherEntry QLabel[nexRole="pill"][nexTone="danger"]{background:{{danger.bg}};color:{{danger}}}
QDialog#ExpenseVoucherEntry QLabel[nexRole="pill"][nexTone="info"]{background:{{info}};color:{{on.primary}}}
QDialog#ExpenseVoucherEntry QFrame#frameApproval QLabel[nexRole="pill"]{background:#C2410C;color:{{on.primary}}}
QDialog#ExpenseVoucherEntry QFrame[nexRole="strip"]{background:#F8FAFC;border:1px solid {{border}};border-radius:6px}
QDialog#ExpenseVoucherEntry QFrame[nexRole="strip"] QLabel#lblMoneyDot{color:{{success}}}
QDialog#ExpenseVoucherEntry QFrame[nexRole="facts"]{background:#F8FAFC;border:1px solid {{border}};border-radius:6px}
QDialog#ExpenseVoucherEntry QFrame[nexRole="facts"] QLabel[nexRole="factValue"]{background:{{surface}};border:1px solid {{border}};border-radius:3px;padding:3px 8px;color:{{text.muted}}}
QDialog#ExpenseVoucherEntry QFrame[nexRole="gst"]{background:#EFF6FF;border:1px solid #BFDBFE;border-radius:6px}
QDialog#ExpenseVoucherEntry QFrame[nexRole="gst"] QLabel{background:transparent}
QDialog#ExpenseVoucherEntry QFrame[nexRole="balance"]{background:#F8FAFC;border:1px solid {{border}};border-radius:6px}
QDialog#ExpenseVoucherEntry QFrame[nexRole="balance"][nexTone="success"]{background:#F0FDF4;border-color:#BBF7D0}
QDialog#ExpenseVoucherEntry QFrame[nexRole="balance"][nexTone="danger"]{background:#FEF2F2;border-color:#FECACA}
QDialog#ExpenseVoucherEntry QFrame[nexRole="info"]{background:#F8FAFC;border:1px solid {{border}};border-radius:6px}
QDialog#ExpenseVoucherEntry QFrame[nexRole="approval"]{background:#FFFBEB;border:1px solid #F5D78E;border-radius:6px}
QDialog#ExpenseVoucherEntry QFrame[nexRole="approval"] QLabel#lblApprovalCode{color:#B45309;font-weight:bold}
QDialog#ExpenseVoucherEntry QFrame[nexRole="approval"] QLabel#valApprovalAmount{color:#B45309;font-weight:bold}
QDialog#ExpenseVoucherEntry QLabel[nexRole="refusals"]{background:{{danger.bg}};color:{{danger}};border:1px solid #FECACA;border-radius:4px;padding:7px 12px}
QDialog#ExpenseVoucherEntry QLabel[nexRole="legSide"]{color:{{primary}};font-family:"DejaVu Sans Mono", "Consolas", monospace;font-weight:bold}
QDialog#ExpenseVoucherEntry QTableWidget{border:1px solid #CBD0D7;gridline-color:#DCDFE4;background:{{surface}}}
QDialog#ExpenseVoucherEntry QTableWidget QComboBox,QDialog#ExpenseVoucherEntry QTableWidget QLineEdit,QDialog#ExpenseVoucherEntry QTableWidget QDoubleSpinBox{margin:2px 3px}
QDialog#ExpenseVoucherEntry QPushButton[nexRole="danger"]{color:{{danger}};border:1px solid {{danger}};background:{{surface}}}
QDialog#ExpenseVoucherEntry QPushButton#btnSaveDraft,QDialog#ExpenseVoucherEntry QPushButton#btnPost,QDialog#ExpenseVoucherEntry QPushButton#btnNew{min-width:120px;padding:6px 16px;font-weight:bold}
QDialog#SettlementReconciliationEntry,QWidget QDialog#SettlementReconciliationEntry,QDialog#SettlementReconciliationEntry QDialog{background-color:{{surface.alt}}}
QDialog#SettlementReconciliationEntry QLabel[nexRole="title"]{font-size:22px;font-weight:bold;color:{{text}}}
QDialog#SettlementReconciliationEntry QLabel[nexRole="muted"]{color:{{text.muted}};font-size:12px}
QDialog#SettlementReconciliationEntry QLabel[nexRole="sectionCap"]{color:{{primary}};font-weight:bold;font-size:12px}
QDialog#SettlementReconciliationEntry QLabel[nexRole="code"]{color:{{text.muted}};font-family:"DejaVu Sans Mono", "Consolas", monospace;font-size:11px}
QDialog#SettlementReconciliationEntry QLabel[nexRole="cap"]{color:{{text.muted}};font-size:11px}
QDialog#SettlementReconciliationEntry QFrame[nexRole="facts"]{background:#F8FAFC;border:1px solid {{border}};border-radius:6px}
QDialog#SettlementReconciliationEntry QFrame[nexRole="facts"] QLabel{background:transparent;border:none;font-weight:bold}
QDialog#SettlementReconciliationEntry QFrame[nexRole="facts"] QLabel[nexRole="cap"],QDialog#SettlementReconciliationEntry QFrame[nexRole="facts"] QLabel[nexRole="muted"]{font-weight:normal}
QDialog#SettlementReconciliationEntry QFrame[nexRole="facts"] QLabel#valNet[nexTone="success"]{color:{{success}}}
QDialog#SettlementReconciliationEntry QFrame[nexRole="panel"]{background:{{surface}};border:1px solid {{border}};border-radius:6px}
QDialog#SettlementReconciliationEntry QFrame[nexRole="panel"] QLabel{background:transparent;border:none}
QDialog#SettlementReconciliationEntry QFrame[nexRole="suggest"]{background:{{surface}};border:1px solid {{border}};border-radius:6px}
QDialog#SettlementReconciliationEntry QFrame[nexRole="suggest"][nexTone="warning"]{background:#FFFBEB;border:2px solid #F5D78E}
QDialog#SettlementReconciliationEntry QFrame[nexRole="suggest"][nexTone="danger"]{background:#FEF2F2;border:1px solid #FECACA}
QDialog#SettlementReconciliationEntry QFrame[nexRole="suggest"] QLabel{background:transparent;border:none}
QDialog#SettlementReconciliationEntry QLabel[nexRole="suggestCap"]{color:#B45309;font-weight:bold}
QDialog#SettlementReconciliationEntry QLabel[nexRole="why"]{background:{{surface}};border:1px solid {{border}};border-radius:4px;padding:6px 10px;color:{{success}}}
QDialog#SettlementReconciliationEntry QPushButton[nexRole="chip"]{border:1px solid {{border}};border-radius:12px;padding:3px 12px;background:{{surface.alt}};color:{{text.muted}};min-width:0px}
QDialog#SettlementReconciliationEntry QPushButton[nexRole="chip"]:checked{background:{{primary.soft}};color:{{primary}};border-color:{{primary.soft.border}};font-weight:bold}
QDialog#SettlementReconciliationEntry QPushButton[nexRole="danger"]{color:{{danger}};border:1px solid {{danger}};background:{{surface}}}
QDialog#SettlementReconciliationEntry QPushButton[nexRole="danger"]:disabled{color:#E3A3A8;border-color:#F1C9CC}
QDialog#SettlementReconciliationEntry QTableWidget{border:1px solid #CBD0D7;gridline-color:#DCDFE4;background:{{surface}}}
QDialog#SettlementReconciliationEntry QTabWidget#tabs::pane{background:{{surface}};border:1px solid {{border}};border-radius:6px;top:-1px}
QDialog#SettlementReconciliationEntry QTabWidget#tabs > QWidget,QDialog#SettlementReconciliationEntry QTabWidget#tabs QStackedWidget > QWidget{background:{{surface}}}
QDialog#SettlementReconciliationEntry QTabWidget#tabs QTabBar::tab{padding:8px 20px;margin-right:4px;border:1px solid {{border}};border-bottom:none;border-top-left-radius:6px;border-top-right-radius:6px;background:{{surface.alt}};color:{{text.muted}}}
QDialog#SettlementReconciliationEntry QTabWidget#tabs QTabBar::tab:selected{background:{{surface}};color:{{text}};font-weight:bold;border-top:3px solid {{primary}}}
QDialog#SettlementImportDialog,QDialog#SettlementFormatDialog{background-color:{{surface}}}
QDialog#SettlementImportDialog QLabel[nexRole="dlgTitle"],QDialog#SettlementFormatDialog QLabel[nexRole="dlgTitle"]{font-size:18px;font-weight:bold;color:{{text}}}
QDialog#SettlementImportDialog QLabel[nexRole="muted"],QDialog#SettlementFormatDialog QLabel[nexRole="muted"]{color:{{text.muted}};font-size:12px}
QDialog#SettlementImportDialog QLabel[nexRole="formCap"],QDialog#SettlementFormatDialog QLabel[nexRole="formCap"]{color:{{primary}};font-weight:bold;font-size:12px;padding:6px 0 5px 0;border:0px solid {{border}};border-bottom-width:1px}
QDialog#SettlementImportDialog QFrame[nexRole="facts"]{background:#F8FAFC;border:1px solid {{border}};border-radius:6px}
QDialog#SettlementImportDialog QFrame[nexRole="facts"] QLabel{background:transparent;border:none;font-weight:bold}
QDialog#SettlementImportDialog QFrame[nexRole="facts"] QLabel[nexRole="cap"]{color:{{text.muted}};font-size:11px;font-weight:normal}
QDialog#SettlementFormatDialog QLabel[nexRole="problems"]{color:{{danger}}}
QDialog#SettlementFormatDialog QTableWidget{border:1px solid #CBD0D7;gridline-color:#DCDFE4;background:{{surface}}}
QDialog#TillSlipCheckDialog,QWidget QDialog#TillSlipCheckDialog,QDialog#TillSlipCheckDialog QDialog{background-color:{{surface.alt}}}
QDialog#TillSlipCheckDialog QLabel[nexRole="title"]{font-size:20px;font-weight:bold;color:{{text}}}
QDialog#TillSlipCheckDialog QLabel[nexRole="muted"]{color:{{text.muted}};font-size:12px}
QDialog#TillSlipCheckDialog QLabel[nexRole="strong"]{font-weight:bold;color:{{text}}}
QDialog#TillSlipCheckDialog QLabel[nexRole="cap"]{color:{{text.muted}};font-size:11px}
QDialog#TillSlipCheckDialog QFrame[nexRole="facts"]{background:#F8FAFC;border:1px solid {{border}};border-radius:6px}
QDialog#TillSlipCheckDialog QFrame[nexRole="facts"] QLabel{background:transparent;border:none}
QDialog#TillSlipCheckDialog QFrame[nexRole="facts"] QLabel[nexRole="factValue"]{background:{{surface}};border:1px solid {{border}};border-radius:3px;padding:3px 8px;color:{{text}}}
QDialog#TillSlipCheckDialog QFrame[nexRole="facts"] QLabel[nexRole="factValue"][nexTone="danger"]{border:2px solid {{danger}};color:{{danger}};font-weight:bold}
QDialog#TillSlipCheckDialog QFrame[nexRole="facts"] QLabel[nexRole="code"]{background:{{surface.alt}};border:1px solid {{border}};border-radius:3px;padding:3px 8px;color:{{text.muted}};font-family:"DejaVu Sans Mono", "Consolas", monospace;font-size:11px}
QDialog#TillSlipCheckDialog QFrame[nexRole="panel"]{background:#F8FAFC;border:1px solid {{border}};border-radius:6px}
QDialog#TillSlipCheckDialog QFrame[nexRole="panel"] QLabel{background:transparent;border:none}
QDialog#TillSlipCheckDialog QFrame[nexRole="panel"] QLabel[nexTone="danger"]{color:{{danger}}}
QDialog#TillSlipCheckDialog QFrame[nexRole="approval"]{background:#FFFBEB;border:1px solid #F5D78E;border-radius:6px}
QDialog#TillSlipCheckDialog QFrame[nexRole="approval"] QLabel{background:transparent;border:none}
QDialog#TillSlipCheckDialog QFrame[nexRole="approval"] QLabel[nexRole="pill"]{background:#C2410C;color:{{on.primary}};font-size:10px;font-weight:bold;padding:2px 8px;border-radius:9px}
QDialog#TillSlipCheckDialog QFrame[nexRole="approval"] QLabel#lblApprovalCode{color:{{warning}};font-weight:bold;font-family:"DejaVu Sans Mono", "Consolas", monospace}
QDialog#TillSlipCheckDialog QFrame[nexRole="approval"] QLabel#valApprovalAmount{color:#C2410C;font-weight:bold}
QDialog#TillSlipCheckDialog QFrame[nexRole="approval"] QLabel[nexRole="muted"]{color:#92400E;font-size:11px}
QDialog#TillSlipCheckDialog QTableWidget{border:1px solid #CBD0D7;gridline-color:#DCDFE4;background:{{surface}}}
QDialog#TillSlipCheckDialog QHeaderView::section{background:#E2E5EA;color:{{text}};font-weight:bold;border:none;border-right:1px solid #CBD0D7;border-bottom:1px solid #CBD0D7;padding:5px 8px}
QDialog#TillSlipCheckDialog QPushButton{min-width:110px;padding:6px 14px;font-weight:bold}
QDialog#TillSlipCheckDialog QPushButton#btnAddSlip,QDialog#TillSlipCheckDialog QPushButton#btnRemoveSlip{min-width:80px;font-weight:normal}
AppMessage#appMessage QLabel#msgTitle{color:{{text}};font-size:15px;font-weight:bold}
AppMessage#appMessage QLabel#msgText{color:{{text}}}
AppMessage#appMessage QLabel#msgDetail{color:{{text.muted}};font-size:11px}
AppMessage#appMessage[nexTone="warning"] QLabel#msgDetail,AppMessage#appMessage[nexTone="critical"] QLabel#msgDetail{color:{{text}}}
AppMessage#appMessage[nexTone="info"],AppMessage#appMessage[nexTone="confirm"]{background-color:{{surface}};border:2px solid {{primary}};border-radius:12px}
AppMessage#appMessage[nexTone="info"] QLabel#msgIcon,AppMessage#appMessage[nexTone="confirm"] QLabel#msgIcon{background-color:{{primary}};color:{{surface}};border-radius:20px;font-size:20px;font-weight:bold}
AppMessage#appMessage[nexTone="info"] QLabel#msgDivider,AppMessage#appMessage[nexTone="confirm"] QLabel#msgDivider{background-color:{{primary}}}
AppMessage#appMessage[nexTone="info"] QPushButton,AppMessage#appMessage[nexTone="confirm"] QPushButton{background-color:{{surface}};color:{{primary}};border:2px solid {{primary}};border-radius:6px;font-size:13px;font-weight:bold}
AppMessage#appMessage[nexTone="info"] QPushButton:hover,AppMessage#appMessage[nexTone="confirm"] QPushButton:hover,AppMessage#appMessage[nexTone="info"] QPushButton:focus,AppMessage#appMessage[nexTone="confirm"] QPushButton:focus{background-color:{{primary.soft}}}
AppMessage#appMessage[nexTone="info"] QPushButton:default,AppMessage#appMessage[nexTone="confirm"] QPushButton:default{background-color:{{primary}};color:{{surface}}}
AppMessage#appMessage[nexTone="info"] QPushButton:default:hover,AppMessage#appMessage[nexTone="confirm"] QPushButton:default:hover,AppMessage#appMessage[nexTone="info"] QPushButton:pressed,AppMessage#appMessage[nexTone="confirm"] QPushButton:pressed{background-color:{{primary.hover}};color:{{surface}};border-color:{{primary.hover}}}
AppMessage#appMessage[nexTone="warning"]{background-color:{{warning.bg}};border:2px solid {{warning}};border-radius:12px}
AppMessage#appMessage[nexTone="warning"] QLabel#msgIcon{background-color:{{warning}};color:{{surface}};border-radius:20px;font-size:20px;font-weight:bold}
AppMessage#appMessage[nexTone="warning"] QLabel#msgDivider{background-color:{{warning}}}
AppMessage#appMessage[nexTone="warning"] QPushButton{background-color:{{surface}};color:{{warning}};border:2px solid {{warning}};border-radius:6px;font-size:13px;font-weight:bold}
AppMessage#appMessage[nexTone="warning"] QPushButton:hover,AppMessage#appMessage[nexTone="warning"] QPushButton:focus{background-color:{{surface.alt}}}
AppMessage#appMessage[nexTone="warning"] QPushButton:default{background-color:{{warning}};color:{{surface}}}
AppMessage#appMessage[nexTone="warning"] QPushButton:default:hover,AppMessage#appMessage[nexTone="warning"] QPushButton:pressed{background-color:{{text}};color:{{surface}};border-color:{{text}}}
AppMessage#appMessage[nexTone="critical"]{background-color:{{danger.bg}};border:2px solid {{danger}};border-radius:12px}
AppMessage#appMessage[nexTone="critical"] QLabel#msgIcon{background-color:{{danger}};color:{{surface}};border-radius:20px;font-size:20px;font-weight:bold}
AppMessage#appMessage[nexTone="critical"] QLabel#msgDivider{background-color:{{danger}}}
AppMessage#appMessage[nexTone="critical"] QPushButton{background-color:{{surface}};color:{{danger}};border:2px solid {{danger}};border-radius:6px;font-size:13px;font-weight:bold}
AppMessage#appMessage[nexTone="critical"] QPushButton:hover,AppMessage#appMessage[nexTone="critical"] QPushButton:focus{background-color:{{surface.alt}}}
AppMessage#appMessage[nexTone="critical"] QPushButton:default{background-color:{{danger}};color:{{surface}}}
AppMessage#appMessage[nexTone="critical"] QPushButton:default:hover,AppMessage#appMessage[nexTone="critical"] QPushButton:pressed{background-color:{{text}};color:{{surface}};border-color:{{text}}}
AppMessage#appMessage QComboBox#msgPreset,AppMessage#appMessage QLineEdit#msgInput{background-color:{{surface}};color:{{text}};border:2px solid {{primary}};border-radius:6px;padding:6px 8px;font-size:13px}
AppMessage#appMessage QLineEdit#msgInput:read-only{background-color:{{surface.alt}};color:{{text}};border-color:{{border}}}
AppMessage#appMessage QPushButton:disabled,AppMessage#appMessage QPushButton:default:disabled{background-color:{{surface.alt}};color:{{text.muted}};border:2px solid {{border}}}
QLabel[nexRole="badgePill"][nexBadge="neutral"]{background:#ececec;color:#565656;border-radius:7px;padding:1px 8px;font-weight:600;font-size:10px}
QLabel[nexRole="badgeText"][nexBadge="neutral"]{color:#565656;font-weight:600}
QLabel[nexRole="badgeHead"][nexBadge="neutral"]{background:#ececec;color:#565656;border-radius:6px;padding:6px 10px;font-weight:600}
QLabel[nexRole="badgePill"][nexBadge="progress"]{background:#e5ecf3;color:#20528c;border-radius:7px;padding:1px 8px;font-weight:600;font-size:10px}
QLabel[nexRole="badgeText"][nexBadge="progress"]{color:#20528c;font-weight:600}
QLabel[nexRole="badgeHead"][nexBadge="progress"]{background:#e5ecf3;color:#20528c;border-radius:6px;padding:6px 10px;font-weight:600}
QLabel[nexRole="badgePill"][nexBadge="success"]{background:#e5f3ea;color:#208c48;border-radius:7px;padding:1px 8px;font-weight:600;font-size:10px}
QLabel[nexRole="badgeText"][nexBadge="success"]{color:#208c48;font-weight:600}
QLabel[nexRole="badgeHead"][nexBadge="success"]{background:#e5f3ea;color:#208c48;border-radius:6px;padding:6px 10px;font-weight:600}
QLabel[nexRole="badgePill"][nexBadge="warning"]{background:#f3eee5;color:#8c6420;border-radius:7px;padding:1px 8px;font-weight:600;font-size:10px}
QLabel[nexRole="badgeText"][nexBadge="warning"]{color:#8c6420;font-weight:600}
QLabel[nexRole="badgeHead"][nexBadge="warning"]{background:#f3eee5;color:#8c6420;border-radius:6px;padding:6px 10px;font-weight:600}
QLabel[nexRole="badgePill"][nexBadge="danger"]{background:#f3e6e5;color:#8c2420;border-radius:7px;padding:1px 8px;font-weight:600;font-size:10px}
QLabel[nexRole="badgeText"][nexBadge="danger"]{color:#8c2420;font-weight:600}
QLabel[nexRole="badgeHead"][nexBadge="danger"]{background:#f3e6e5;color:#8c2420;border-radius:6px;padding:6px 10px;font-weight:600}
QLabel[nexRole="badgePill"][nexBadge="locked"]{background:#e9ebef;color:#424f6a;border-radius:7px;padding:1px 8px;font-weight:600;font-size:10px}
QLabel[nexRole="badgeText"][nexBadge="locked"]{color:#424f6a;font-weight:600}
QLabel[nexRole="badgeHead"][nexBadge="locked"]{background:#e9ebef;color:#424f6a;border-radius:6px;padding:6px 10px;font-weight:600}
QLabel[nexRole="noteCode"]{font-family:monospace;font-size:10px}
QLabel[nexRole="noteHint"]{color:{{text.muted}};font-size:10px}
QLabel[nexRole="caption"]{font-weight:600}
QLabel[nexRole="hintBar"]{color:#666;padding:2px 4px}
QFrame[nexRole="toolbarRule"]{color:#e0e0e8}
QPushButton[nexRole="pager"]{background:#fff;color:#444;padding:0px;border:1px solid #e0e0e8;border-radius:5px;font-size:13px;padding:0;margin:0;min-width:32px;max-width:32px;min-height:32px;max-height:32px}
QPushButton[nexRole="pager"]:hover{background:#f5f5fa;border-color:#8b1a1a;color:#8b1a1a}
QPushButton[nexRole="pager"][nexTone="active"],QPushButton[nexRole="pager"][nexTone="active"]:hover{background:#8b1a1a;color:#fff;border:1px solid #8b1a1a;border-radius:5px;font-size:13px;font-weight:700}
QFrame#nexTokenFrame{border:1px solid #E5E7EB;background:#FFFFFF}
QFrame#nexTokenFrame QLineEdit{border:none;background:transparent}
QFrame#nexChip{background:#EFF6FF;border:1px solid #BFDBFE;border-radius:6px}
QFrame#nexChip QLabel{background:transparent;color:#1E3A8A}
QFrame#nexChip QPushButton{border:none;background:transparent;padding:0px;color:#1E3A8A;font-weight:bold}
QFrame#nexChip QPushButton:hover{color:{{primary}}}
QToolButton#nexDropButton{width:28px;border:none;border-left:1px solid #E5E7EB;border-top-right-radius:8px;border-bottom-right-radius:8px;background-color:transparent;padding:0px}
QToolButton#nexDropButton:hover{background-color:#F8FAFC}
QToolButton#nexDropButton:pressed{background-color:#F1F5F9}
QMenu#nexHeaderMenu::item{padding:5px;border-left:0px solid #dfdfdf}
QMenu#nexHeaderMenu::item:selected{border:1px solid white}
NexPopupWindow{border:1px solid gray}
NexPopupWindow QLineEdit#popupSearch{border:1px solid black;padding:1px}
QLabel#sectionHeading{color:#2563EB;font-weight:bold;letter-spacing:0.3px}
QFrame#sectionRule{color:#E5E7EB}
QToolButton#fetchButton{border:none;background:transparent;padding:0px;color:black}
QToolButton#fetchButton:hover{color:#991B1E}
QToolButton#fetchButton:pressed{color:#5F0D0F}
QToolButton#fetchButton:disabled{color:#CBD5E1}
QToolButton#comboClear{border:none;background:transparent;color:#94A3B8;font-size:11px;font-weight:bold}
QToolButton#comboClear:hover{color:{{primary}}}
QToolButton#comboClear:pressed{color:#5F0D0F}
QLabel#imgThumb{border:1px solid #E5E7EB;border-radius:4px;background:#FFFFFF}
QLabel#bandTitle{font-weight:bold;color:#444}
QLabel#bandTitle[nexTone="danger"]{color:#c01c28}
QLabel#bandHint{color:#666;font-size:11px}
QLabel#bandHint[nexTone="info"]{color:#1a5fb4}
QLabel#bandHint[nexTone="danger"]{color:#c01c28;font-weight:bold}
QLabel#adjustTotal{font:12pt;padding:2px 6px;font-weight:bold;color:white;border-radius:3px;background:#8E24AA}
QLabel#adjustHint{color:#616161}
QDialog#TxnShippingDialog[nexRole="shipping"]{background-color:#FBF2F2}
QDialog#TxnShippingDialog[nexRole="shipping"] QGroupBox{border:1px solid #E5D5D5;border-radius:8px;margin-top:10px;padding:8px 6px 6px 6px}
QDialog#TxnShippingDialog[nexRole="shipping"] QGroupBox::title{subcontrol-origin:margin;subcontrol-position:top left;left:10px;padding:0 4px;color:#2563EB;font-weight:bold}
QDialog#TxnShippingDialog[nexRole="shipping"] QLineEdit[readOnly="true"]{background:#F3F4F6;color:#374151}
QLabel#lblState[nexTone="required"]{background:#FEE2E2;color:#991B1B;border:1px solid #FCA5A5;border-radius:4px;padding:4px 8px;font-weight:bold}
QLabel#lblState[nexTone="declared"]{background:#DBEAFE;color:#1E40AF;border:1px solid #93C5FD;border-radius:4px;padding:4px 8px}
QLabel#lblState[nexTone="posted"]{background:#FEF3C7;color:#92400E;border:1px solid #FCD34D;border-radius:4px;padding:4px 8px}
QLabel#lblState[nexTone="readonly"]{background:#F3F4F6;color:#374151;border:1px solid #D1D5DB;border-radius:4px;padding:4px 8px}
QWidget#LoginWindow{background:#f4f8ff;font-family:"Noto Sans", "Segoe UI", Arial;color:#0f172a}
QWidget#LoginWindow QFrame#loginCard{background:#ffffff;border:1px solid #dce5f2;border-radius:16px}
QWidget#LoginWindow QLabel#lblWelcome{font-size:20px;font-weight:800;color:#101828}
QWidget#LoginWindow QLabel#lblSubTitle{font-size:11px;color:#667085}
QWidget#LoginWindow QLabel.formLabel{font-size:10px;font-weight:700;color:#111827}
QWidget#LoginWindow QFrame.inputBox{background:#ffffff;border:1px solid #d5deea;border-radius:6px}
QWidget#LoginWindow QFrame.inputBox:focus-within{border:1px solid #2563eb}
QWidget#LoginWindow QLineEdit{border:none;background:transparent;font-size:12px;color:#111827;padding:0px}
QWidget#LoginWindow QLineEdit::placeholder{color:#8b96a8}
QWidget#LoginWindow QPushButton#btnLogin{background:#1f67e8;color:white;border:none;border-radius:6px;font-size:16px;font-weight:800}
QWidget#LoginWindow QPushButton#btnLogin:hover{background:#185bd4}
QWidget#LoginWindow QPushButton#btnLogin:pressed{background:#164eb7}
QWidget#LoginWindow QFrame#dateCard{background:#f1f6ff;border:none;border-radius:8px}
QWidget#LoginWindow QLabel#lblDate{font-size:13px;font-weight:800;color:#111827}
QWidget#LoginWindow QLabel#lblTime{font-size:23px;font-weight:900;color:#07377f}
QWidget#LoginWindow QLabel#lblAmPm{font-size:13px;font-weight:800;color:#1f67e8}
QWidget#LoginWindow QLabel#lblProductive{font-size:10px;color:#717b8c}
QWidget#LoginWindow{qproperty-iconTint:{{text.muted}};qproperty-iconFocusTint:{{primary}};qproperty-panelIconTint:{{on.primary}};qproperty-buttonShadowTint:{{primary}}}
QWidget#LoginWindow QFrame#frameSignIn,QWidget#LoginWindow QFrame#framePanelHost{background:{{surface}};border:none;font-family:"Inter", "Noto Sans", "Segoe UI";color:{{text}}}
QWidget#LoginWindow QFrame#frameSignIn QLabel,QWidget#LoginWindow QFrame#framePanelHost QLabel{background:transparent}
QWidget#LoginWindow QFrame#frameSignIn QLabel#lblBrandLogo{background:{{primary}};color:{{on.primary}};border-radius:10px;font-size:13px;font-weight:700}
QWidget#LoginWindow QFrame#frameSignIn QLabel#lblBrandName{color:{{text}};font-size:16px;font-weight:700;letter-spacing:-0.3px}
QWidget#LoginWindow QFrame#frameSignIn QLabel#lblWelcome{color:{{text}};font-size:25px;font-weight:700;letter-spacing:-0.8px}
QWidget#LoginWindow QFrame#frameSignIn QLabel#lblSubTitle{color:{{text.muted}};font-size:13px;letter-spacing:-0.2px}
QWidget#LoginWindow QFrame#frameSignIn QLabel[nexRole="loginFieldLabel"]{color:{{text.muted}};font-size:11px;font-weight:600;letter-spacing:0.4px}
QWidget#LoginWindow QFrame#frameSignIn QLabel[nexRole="loginFieldLabel"][nexTone="focus"]{color:{{primary}}}
QWidget#LoginWindow QFrame#frameSignIn QFrame[nexRole="loginFieldLine"]{background:transparent;border:none;border-bottom:2px solid {{border}}}
QWidget#LoginWindow QFrame#frameSignIn QFrame[nexRole="loginFieldLine"][nexTone="focus"]{border-bottom:2px solid {{primary}}}
QWidget#LoginWindow QFrame#frameSignIn QLineEdit{border:none;background:transparent;color:{{text}};font-size:14px;padding:0px;selection-background-color:{{primary.soft.border}};selection-color:{{text}}}
QWidget#LoginWindow QFrame#frameSignIn QPushButton#btnLogin{background:{{primary}};color:{{on.primary}};border:none;border-radius:10px;font-size:14px;font-weight:600}
QWidget#LoginWindow QFrame#frameSignIn QPushButton#btnLogin:hover,QWidget#LoginWindow QFrame#frameSignIn QPushButton#btnLogin:pressed{background:{{primary.hover}}}
QWidget#LoginWindow QFrame#frameSignIn QPushButton#btnLogin:focus{border:2px solid {{primary.soft.border}}}
QWidget#LoginWindow QFrame#frameSignIn QPushButton#btnLogin:disabled{background:{{primary.hover}};color:{{primary.soft.border}}}
QWidget#LoginWindow QFrame#frameSignIn QLabel#lblCopyright,QWidget#LoginWindow QFrame#frameSignIn QLabel#lblVersion{color:{{text.muted}};font-size:11px}
QWidget#LoginWindow QFrame#framePanelHost QFrame#frameBrandPanel{border:none;border-radius:18px;background-color:qlineargradient(x1: 0, y1: 0, x2: 0.47, y2: 1.21, stop: 0 {{primary}}, stop: 0.7 {{primary.hover}}, stop: 1 {{primary.hover}})}
QWidget#LoginWindow QFrame#framePanelHost QFrame#frameBrandShade{border:none;border-radius:18px;background-color:qlineargradient(x1: 0, y1: 0, x2: 0.47, y2: 1.21, stop: 0 rgba(0, 0, 0, 0), stop: 0.7 rgba(0, 0, 0, 0), stop: 1 rgba(0, 0, 0, 72));background-image:url(:/resources/assets/icons/login_rings.svg);background-position:top right;background-repeat:no-repeat}
QWidget#LoginWindow QFrame#framePanelHost QFrame#frameBrandShade QLabel{color:{{on.primary}}}
QWidget#LoginWindow QFrame#framePanelHost QLabel#lblTime{font-size:25px;font-weight:700;letter-spacing:-0.6px}
QWidget#LoginWindow QFrame#framePanelHost QLabel#lblDate{color:{{primary.soft.border}};font-size:12px;font-weight:500}
QWidget#LoginWindow QFrame#framePanelHost QFrame[nexRole="loginTile"]{background:rgba(255, 255, 255, 20);border:1px solid rgba(255, 255, 255, 36);border-radius:13px}
QWidget#LoginWindow QFrame#framePanelHost QFrame[nexRole="loginTile"] QLabel{background:transparent;border:none;font-size:12px;font-weight:600}
QWidget#LoginWindow QFrame#framePanelHost QFrame#frameBrandRule{background:{{on.primary}};border:none;border-radius:1px}
QWidget#LoginWindow QFrame#framePanelHost QLabel#lblBrandTagline{color:{{primary.soft.border}};font-size:12px}
QDialog#TxnHistoryDialog,QWidget QDialog#TxnHistoryDialog{background-color:#FFFFFF}
QDialog#TxnHistoryDialog QFrame#lineHistoryTitle{border:none;border-top:1px solid #E5E7EB;max-height:1px}
QDialog#TxnHistoryDialog QLabel#lblHistorySummary{background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px;padding:8px 12px;color:#374151;font-size:12px}
QDialog#TxnHistoryDialog QLabel#lblHistoryEmpty{color:#6B7280;font-size:13px}
QDialog#LoyaltyStatusEntry,QWidget QDialog#LoyaltyStatusEntry,QDialog#LoyaltyStatusEntry QDialog{background-color:#FFFFFF}
QDialog#LoyaltyStatusEntry QLabel#lblFormTitle{font-size:20px;font-weight:bold;color:#111827}
QDialog#LoyaltyStatusEntry QLabel#lblSubtitle{color:#6B7280;font-size:12px}
QDialog#LoyaltyStatusEntry QLabel#lblStatisticalPill{background:#E8EEFC;color:#1D4ED8;font-weight:600;font-size:11px;padding:3px 12px;border-radius:10px}
QDialog#LoyaltyStatusEntry Line#lineTitle,QDialog#LoyaltyStatusEntry Line#lineTitle *{color:#E5E7EB}
QDialog#LoyaltyStatusEntry QFrame[filterStrip="true"]{background:#FAFAFB;border:1px solid #E5E7EB;border-radius:6px}
QDialog#LoyaltyStatusEntry QFrame[filterStrip="true"] QLabel{background:transparent}
QDialog#LoyaltyStatusEntry QFrame[filterBar="true"]{background:#FAFAFB;border:1px solid #E5E7EB;border-radius:6px}
QDialog#LoyaltyStatusEntry QFrame[filterBar="true"] QLabel{background:transparent}
QDialog#LoyaltyStatusEntry QLabel[filterSummary="true"]{color:#111827;font-weight:600;padding-left:6px}
QDialog#LoyaltyStatusEntry QLabel[cap="true"]{color:#6B7280}
QDialog#LoyaltyStatusEntry QLabel[note="true"]{color:#6B7280;font-size:11px}
QDialog#LoyaltyStatusEntry QFrame[tile="true"]{background:#FFFFFF;border:1px solid #E5E7EB;border-radius:6px}
QDialog#LoyaltyStatusEntry QFrame[tile="true"] QLabel{background:transparent;border:none}
QDialog#LoyaltyStatusEntry QLabel[figureCaption="true"]{color:#6B7280;font-size:11px}
QDialog#LoyaltyStatusEntry QLabel[figureValue="true"]{color:#111827;font-size:17px;font-weight:bold}
QDialog#LoyaltyStatusEntry QLabel[figureCount="true"]{color:#6B7280;font-size:11px}
QDialog#LoyaltyStatusEntry QLabel#tileOutstandingValue,QDialog#LoyaltyStatusEntry QLabel#tileExpValueValue{color:{{primary}}}
QDialog#LoyaltyStatusEntry QLabel#tileEarnedValue{color:#15803D}
QDialog#LoyaltyStatusEntry QLabel#tileRedeemedValue{color:#1D4ED8}
QDialog#LoyaltyStatusEntry QLabel#tileEligibleValue{color:#0F766E}
QDialog#LoyaltyStatusEntry QLabel#tileExpiringValue,QDialog#LoyaltyStatusEntry QLabel#tileExp2Value{color:#B45309}
QDialog#LoyaltyStatusEntry QLabel#tileExp1Value{color:#B91C1C}
QDialog#LoyaltyStatusEntry QLabel[sectionHeading="true"]{color:{{primary}};font-size:11px;font-weight:bold;letter-spacing:0.5px}
QDialog#LoyaltyStatusEntry QFrame[card="true"]{background:#FFFFFF;border:1px solid #E5E7EB;border-radius:6px}
QDialog#LoyaltyStatusEntry QFrame[card="true"] QLabel{background:transparent;border:none}
QDialog#LoyaltyStatusEntry QLabel[cardTitle="true"]{color:{{primary}};font-size:11px;font-weight:bold}
QDialog#LoyaltyStatusEntry QLabel[factValue="true"]{color:#111827;font-weight:600}
QDialog#LoyaltyStatusEntry QLabel#lblFactStatus[nexTone="good"]{color:#15803D;font-weight:bold}
QDialog#LoyaltyStatusEntry QLabel#lblFactStatus[nexTone="warning"]{color:#B45309;font-weight:bold}
QDialog#LoyaltyStatusEntry QLabel#lblGiftNow[nexTone="good"]{color:#0F766E;font-weight:600}
QDialog#LoyaltyStatusEntry QLabel#lblUnlotted[nexTone="warning"]{background:#FDF3E3;color:#B45309;padding:4px 8px;border-radius:4px}
QDialog#LoyaltyStatusEntry QLabel#lblMonthlyTotals{font-weight:600;color:#111827}
QDialog#LoyaltyStatusEntry QSplitter::handle{background:transparent}
QDialog#LoyaltyStatusEntry QFrame#frameButtons{background:#F8FAFC;border-top:1px solid #E5E7EB}
QDialog#TillCashPositionEntry QFrame[nexRole="facts"]{background:#F9FAFB;border:1px solid {{border}};border-radius:6px}
QDialog#TillCashPositionEntry QFrame[nexRole="facts"] QLabel{background:transparent;border:none}
QDialog#TillCashPositionEntry QFrame[nexRole="facts"] QLabel[nexRole="cap"]{color:{{text.muted}};font-size:10px;font-weight:bold}
QDialog#TillCashPositionEntry QFrame[nexRole="facts"] QLabel[nexRole="factValue"]{color:{{text}};font-size:15px;font-weight:bold}
QDialog#TillCashPositionEntry QFrame[nexRole="facts"] QLabel[nexRole="factValue"][nexTone="danger"]{color:{{danger}}}
QDialog#TillCashPositionEntry QFrame[nexRole="facts"] QLabel[nexRole="factValue"][nexTone="warning"]{color:#C2410C}
QDialog#TillCashPositionEntry QFrame[nexRole="facts"] QLabel[nexRole="factValue"][nexTone="success"]{color:{{success}}}
QDialog#TillCashPositionEntry QLabel[nexRole="refusals"]{background:#FEF2F2;border:1px solid #FCA5A5;border-radius:6px;padding:6px 10px;color:{{text}}}
QDialog#TillCashPositionEntry QLabel[nexRole="sectionCap"]{color:{{primary}};font-weight:bold;font-size:11px}
QDialog#GodownTransferEntry QFrame[card="true"]{background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px}
QDialog#GodownTransferEntry QLabel[cardTitle="true"]{color:#7B1113;font-weight:bold}
QDialog#GodownTransferEntry QLabel#lblFormTitle{font-size:20px;font-weight:bold;color:#111827}
QDialog#GodownTransferEntry QLineEdit#txtVoucherNo *{background:#F3F4F6;color:#6B7280}
QDialog#GodownTransferEntry QLabel#lblCostNote{color:#7B1113;font-size:11px}
QDialog#GodownTransferEntry QLabel#lblTotalValue{font-size:16px;font-weight:bold;color:#111827}
QDialog#GodownTransferEntry QLabel#lblLines,QDialog#GodownTransferEntry QLabel#lblTotalQty,QDialog#GodownTransferEntry QLabel#lblCharges{font-weight:bold;color:#111827}
QDialog#GodownTransferEntry QGroupBox{background:#FFFFFF;border:1px solid #E5E7EB;border-radius:6px;margin-top:14px;padding-top:8px;font-weight:600;color:#374151}
QDialog#GodownTransferEntry QGroupBox::title{subcontrol-origin:margin;left:10px;padding:0 4px;color:#7B1113}
QDialog#GodownTransferEntry QGroupBox QLabel{font-weight:normal}
QDialog#GodownTransferEntry QLineEdit#txtLoadCharge,QDialog#GodownTransferEntry QLineEdit#txtUnloadCharge{background:#F3F4F6;color:#111827;font-weight:bold}
QDialog#GodownTransferEntry QLabel#lblValidation{background:#FDECEC;color:#B42318;padding:8px 14px;border-radius:4px;font-weight:600}
QDialog#GodownTransferEntry QLabel#lblHint{color:#8b1a1a}
QDialog#GodownTransferEntry QFrame#frameButtons{background:#F8FAFC;border-top:1px solid #E5E7EB}
QDialog#GodownTransferEntry QFrame#frameGodown[nexTone="missing"] NexDropdownSingle,QDialog#GodownTransferEntry QFrame#frameToGodown[nexTone="missing"] NexDropdownSingle{border:1px solid #F87171;border-radius:4px}
QDialog#GodownTransferEntry QLabel#lblStatus[nexTone="posted"]{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:#15803D;background:#E8F5EA}
QDialog#GodownTransferEntry QLabel#lblStatus[nexTone="cancelled"]{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:#B42318;background:#FDE8E8}
QDialog#GodownTransferEntry QLabel#lblStatus[nexTone="draft"]{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:#B45309;background:#FEF3E2}
QDialog#GodownTransferEntry QLabel#lblStatus[nexTone="transit"]{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:#1D4ED8;background:#E8EEFC}
QDialog#GodownTransferEntry QFrame#frameToBranch[nexTone="missing"] NexDropdownSingle{border:1px solid #F87171;border-radius:4px}
QDialog#BranchInwardEntry QFrame[card="true"]{background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px}
QDialog#BranchInwardEntry QLabel[cardTitle="true"]{color:#7B1113;font-weight:bold}
QDialog#BranchInwardEntry QLabel#lblFormTitle{font-size:20px;font-weight:bold;color:#111827}
QDialog#BranchInwardEntry QLineEdit#txtVoucherNo,QDialog#BranchInwardEntry QLineEdit#txtAgainst,QDialog#BranchInwardEntry QLineEdit#txtFromBranch,QDialog#BranchInwardEntry QLineEdit#txtToGodown{background:#F3F4F6;color:#374151}
QDialog#BranchInwardEntry QGroupBox{background:#FFFFFF;border:1px solid #E5E7EB;border-radius:6px;margin-top:14px;padding-top:8px;font-weight:600;color:#374151}
QDialog#BranchInwardEntry QGroupBox::title{subcontrol-origin:margin;left:10px;padding:0 4px;color:#7B1113}
QDialog#BranchInwardEntry QGroupBox QLabel{font-weight:normal}
QDialog#BranchInwardEntry QLineEdit#txtUnloadCharge{background:#F3F4F6;color:#111827;font-weight:bold}
QDialog#BranchInwardEntry QFrame#frameOutcome[nexTone="warn"]{background:#FEF3E2;border:1px solid #F5D9A8;border-radius:6px}
QDialog#BranchInwardEntry QFrame#frameOutcome[nexTone="warn"] QLabel#lblOutcomeTitle{color:#B45309;font-weight:bold}
QDialog#BranchInwardEntry QFrame#frameOutcome[nexTone="good"]{background:#E8F5EA;border:1px solid #B7E0C0;border-radius:6px}
QDialog#BranchInwardEntry QFrame#frameOutcome[nexTone="good"] QLabel#lblOutcomeTitle{color:#15803D;font-weight:bold}
QDialog#BranchInwardEntry QFrame#frameOutcome QLabel#lblOutcome{color:#374151}
QDialog#BranchInwardEntry QLabel#lblValidation{background:#FDECEC;color:#B42318;padding:8px 14px;border-radius:4px;font-weight:600}
QDialog#BranchInwardEntry QLabel#lblHint{color:#8b1a1a}
QDialog#BranchInwardEntry QFrame#frameButtons{background:#F8FAFC;border-top:1px solid #E5E7EB}
QDialog#BranchInwardEntry QLabel#lblStatus[nexTone="posted"]{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:#15803D;background:#E8F5EA}
QDialog#BranchInwardEntry QLabel#lblStatus[nexTone="draft"]{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:#B45309;background:#FEF3E2}
QDialog#BranchInwardEntry QLabel#lblOutcomeTitle[nexTone="warn"]{color:#B45309;font-weight:bold}
QDialog#BranchInwardEntry QLabel#lblOutcomeTitle[nexTone="good"]{color:#15803D;font-weight:bold}
NexPopupWindow{border:1px solid {{primary}};background:{{surface}}}
NexPopupWindow QLabel#popupTitle{color:{{primary}};font-weight:bold;font-size:14px;padding:4px 2px}
NexPopupWindow QLabel#popupHint{color:#9CA3AF;font-size:11px}
NexPopupWindow QLabel#popupRecords{color:{{text.muted}};font-size:11px;font-weight:normal}
NexPopupWindow QLineEdit#popupSearch{border:1px solid {{border}};border-radius:4px;padding:4px 6px}
NexPopupWindow QLineEdit#popupSearch:focus{border:1px solid {{primary}}}
QToolButton[nexRole="masterActionButton"][nexAction="scheduled"]{background-color:#FFFBEB;color:#B45309;border:1px solid #FDE68A}
QToolButton[nexRole="masterActionButton"][nexAction="scheduled"]:hover{background-color:#FEF3C7;border:1px solid #FCD34D;color:#92400E}
QToolButton[nexRole="masterActionButton"][nexAction="scheduled"]:pressed{background-color:#FDE68A;border:1px solid #F59E0B;color:#78350F}
QToolButton[nexRole="masterActionButton"][nexAction="qtyPrice"]{background-color:#F0FDFA;color:#0F766E;border:1px solid #99F6E4}
QToolButton[nexRole="masterActionButton"][nexAction="qtyPrice"]:hover{background-color:#CCFBF1;border:1px solid #5EEAD4;color:#115E59}
QToolButton[nexRole="masterActionButton"][nexAction="qtyPrice"]:pressed{background-color:#99F6E4;border:1px solid #2DD4BF;color:#134E4A}
QToolButton[nexRole="masterActionButton"][nexAction="changeRate"]{background-color:#EEF2FF;color:#4338CA;border:1px solid #C7D2FE}
QToolButton[nexRole="masterActionButton"][nexAction="changeRate"]:hover{background-color:#E0E7FF;border:1px solid #A5B4FC;color:#3730A3}
QToolButton[nexRole="masterActionButton"][nexAction="changeRate"]:pressed{background-color:#C7D2FE;border:1px solid #818CF8;color:#312E81}
QDialog#priceLogFilterDialog{background-color:#FFFFFF}
QDialog#priceLogFilterDialog QLabel#lblFilterTitle{color:{{primary}};font-weight:bold;font-size:14px}
QDialog#PriceChangeLog QLabel#lblFilterSummary{color:{{text.muted}};font-size:11px}
QDialog#PriceChangeLog QPushButton#btnFilters[nexTone="active"]{background:{{primary.soft}};border:1px solid {{primary.soft.border}};color:{{primary}};font-weight:bold}
QDialog#AgeingSlabEntry QLabel#lblInfo{background:#E8EEFC;color:#1D4ED8;padding:8px 14px;border-radius:4px}
QDialog#AgeingSlabEntry QLabel#lblStatus[nexTone="default"]{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:#1D4ED8;background:#E8EEFC}
QDialog#AgeingSlabEntry QLabel#lblStatus[nexTone="own"]{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:{{primary}};background:{{primary.soft}}}
QDialog#AgeingSlabEntry QLabel#lblCheck[nexTone="good"]{background:#E8F5EA;color:#15803D;padding:8px 14px;border-radius:4px;font-weight:600}
QDialog#AgeingSlabEntry QLabel#lblCheck[nexTone="bad"]{background:#FDECEC;color:#B42318;padding:8px 14px;border-radius:4px;font-weight:600}
QDialog#AgeingSlabEntry QFrame#frameButtons{background:#F8FAFC;border-top:1px solid #E5E7EB}
QDialog#PurchaseInvoiceEntry QWidget#supplierChips QLabel[nexRole="pill"]{background:{{surface}};border:1px solid {{border}};color:{{text}};font-size:11px;font-weight:bold;padding:2px 10px;border-radius:10px}
QDialog#PurchaseInvoiceEntry QWidget#supplierChips QLabel[nexRole="pill"][nexTone]{border:none;padding:3px 10px}
QDialog#PurchaseInvoiceEntry QWidget#supplierChips QLabel[nexRole="pill"][nexTone="neutral"]{border:1px solid {{border}};padding:2px 10px}
QDialog#PurchaseInvoiceEntry QWidget#supplierChips QLabel[nexRole="pill"][nexTone="warning"]{background:{{warning.bg}};color:{{warning}}}
QDialog#PurchaseInvoiceEntry QWidget#supplierChips QLabel[nexRole="pill"][nexTone="info"]{background:{{info.bg}};color:{{info}}}
QDialog#PurchaseInvoiceEntry QWidget#supplierChips QLabel[nexRole="pill"][nexTone="success"]{background:{{success.bg}};color:{{success}}}
QDialog#PurchaseInvoiceEntry QWidget#supplierChips QLabel[nexRole="pill"][nexTone="danger"]{background:{{danger.bg}};color:{{danger}}}
QDialog#PurchaseInvoiceEntry QLabel#lblItemContext{background:{{surface.alt}};color:{{text}};font-size:12px;padding:6px 12px;border-radius:4px}
QDialog#PurchaseInvoiceEntry QLabel#lblItemContext[nexTone="empty"]{color:{{text.muted}}}
QDialog#PurchaseInvoiceEntry QLabel#lblStatus{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:{{warning}};background:{{warning.bg}}}
QDialog#PurchaseInvoiceEntry QLabel#lblStatus[nexTone="posted"]{color:{{success}};background:{{success.bg}}}
QDialog#PurchaseInvoiceEntry QLabel#lblStatus[nexTone="cancelled"]{color:{{danger}};background:{{danger.bg}}}
QDialog#PurchaseInvoiceEntry QLabel#lblStatus[nexTone="hold"]{color:{{danger}};background:{{warning.bg}}}
QDialog#PurchaseInvoiceEntry QLabel[cap="true"]{color:{{text.muted}}}
QDialog#PurchaseInvoiceEntry QLineEdit:read-only{background:{{surface.alt}};color:{{text.muted}}}
QDialog#PurchaseInvoiceEntry QLineEdit#txtTransport:read-only{background:{{surface}};color:{{text}}}
QDialog#PurchaseInvoiceEntry QLabel#lblPriceKept{color:{{warning}};font-size:12px}
QDialog#PurchaseInvoiceEntry QLabel#lblHint{color:{{text.muted}}}
QDialog#PurchaseInvoiceEntry QPushButton[nexRole="moreChip"]{background:{{surface.alt}};color:{{text}};border:1px solid {{border}};border-radius:10px;padding:2px 10px;font-size:10px;font-weight:bold;min-height:16px}
QDialog#PurchaseInvoiceEntry QPushButton[nexRole="moreChip"]:checked{background:{{primary.soft}};color:{{primary}};border:1px solid {{primary.soft.border}}}
QDialog#PurchaseInvoiceEntry QPushButton[nexRole="moreChip"]:disabled{color:{{text.muted}};border:1px dashed {{border}}}
QDialog#PurchaseInvoiceEntry QDialog#PurchaseAllocDialog{background:{{surface}}}
QDialog#PurchaseInvoiceEntry QFrame#warnStrip QLabel[nexRole="issuePill"]{font-size:10px;font-weight:bold;border-radius:8px;padding:2px 6px;color:{{on.primary}};background:{{warning}}}
QDialog#PurchaseInvoiceEntry QFrame#warnStrip QLabel[nexRole="issuePill"][nexTone="refuse"]{background:{{danger}}}
QDialog#PurchaseInvoiceEntry QFrame#warnStrip QLabel[nexRole="issueCode"]{font-family:monospace;font-weight:bold;font-size:11px;color:{{warning}}}
QDialog#PurchaseInvoiceEntry QFrame#warnStrip QLabel[nexRole="issueCode"][nexTone="refuse"]{color:{{danger}}}
QDialog#PurchaseInvoiceEntry QFrame#warnStrip QCheckBox#chkOverride{color:{{text.muted}}}
QDialog#PurchaseOrderEntry QLabel#lblStatus{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:{{warning}};background:{{warning.bg}}}
QDialog#PurchaseOrderEntry QLabel#lblStatus[nexTone="confirmed"]{color:{{primary}};background:{{primary.soft}}}
QDialog#PurchaseOrderEntry QLabel#lblStatus[nexTone="part_received"]{color:{{info}};background:{{info.bg}}}
QDialog#PurchaseOrderEntry QLabel#lblStatus[nexTone="received"]{color:{{success}};background:{{success.bg}}}
QDialog#PurchaseOrderEntry QLabel#lblStatus[nexTone="closed"]{color:{{text.muted}};background:{{surface.alt}}}
QDialog#PurchaseOrderEntry QLabel#lblStatus[nexTone="cancelled"],QDialog#PurchaseOrderEntry QLabel#lblStatus[nexTone="not_approved"]{color:{{danger}};background:{{danger.bg}}}
QDialog#PurchaseOrderEntry QLabel[cap="true"]{color:{{text.muted}}}
QDialog#PurchaseOrderEntry QLineEdit:read-only{background:{{surface.alt}};color:{{text.muted}}}
QDialog#PurchaseOrderEntry QLabel#lblHint{color:{{text.muted}}}
QDialog#GrnEntry QLabel#lblStatus{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:{{warning}};background:{{warning.bg}}}
QDialog#GrnEntry QLabel#lblStatus[nexTone="posted"]{color:{{primary}};background:{{primary.soft}}}
QDialog#GrnEntry QLabel#lblStatus[nexTone="part"]{color:{{info}};background:{{info.bg}}}
QDialog#GrnEntry QLabel#lblStatus[nexTone="billed"]{color:{{success}};background:{{success.bg}}}
QDialog#GrnEntry QLabel#lblStatus[nexTone="cancelled"]{color:{{danger}};background:{{danger.bg}}}
QDialog#GrnEntry QLabel[nexRole="sectionTitle"]{color:{{primary}};font-weight:bold;font-size:12px}
QDialog#GrnEntry QLabel[nexRole="sectionHint"]{color:{{text.muted}};font-family:monospace;font-size:10px}
QDialog#GrnEntry QLineEdit:read-only{background:{{surface.alt}};color:{{text.muted}}}
QDialog#GrnEntry QLineEdit#txtTransport:read-only{background:{{surface}};color:{{text}}}
QDialog#GrnEntry QLabel#lblHint{color:{{text.muted}}}
QDialog#GrnEntry QDialog#PurchaseAllocDialog{background:{{surface}}}
QDialog#GrnEntry QFrame#totalsStrip QLabel[nexRole="stripCap"]{color:{{text.muted}};font-size:11px}
QDialog#GrnEntry QFrame#totalsStrip QLabel[nexRole="stripValue"]{color:{{text}}}
QDialog#GrnEntry QFrame#totalsStrip QLabel[nexRole="stripValueStrong"]{color:{{text}};font-weight:bold;font-size:15px}
QDialog#GrnEntry QFrame#totalsStrip QLabel[nexTone="warn"]{color:{{warning}}}
QDialog#GrnEntry QFrame#totalsStrip QLabel[nexTone="bad"]{color:{{danger}}}
QDialog#GrnEntry QFrame#totalsStrip QLabel[nexTone="muted"]{color:{{text.muted}}}
QDialog#PurchaseReturnEntry QLabel#lblStatus{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:{{warning}};background:{{warning.bg}}}
QDialog#PurchaseReturnEntry QLabel#lblStatus[nexTone="posted"]{color:{{primary}};background:{{primary.soft}}}
QDialog#PurchaseReturnEntry QLabel#lblStatus[nexTone="cancelled"]{color:{{danger}};background:{{danger.bg}}}
QDialog#PurchaseReturnEntry QLabel[nexRole="sectionTitle"]{color:{{primary}};font-weight:bold;font-size:12px}
QDialog#PurchaseReturnEntry QLabel[nexRole="sectionHint"]{color:{{text.muted}};font-family:monospace;font-size:10px}
QDialog#PurchaseReturnEntry QLabel[cap="true"]{color:{{text.muted}}}
QDialog#PurchaseReturnEntry QLineEdit:read-only{background:{{surface.alt}};color:{{text.muted}}}
QDialog#PurchaseReturnEntry QLineEdit#txtTransport:read-only{background:{{surface}};color:{{text}}}
QDialog#PurchaseReturnEntry QLabel#lblHint{color:{{text.muted}}}
QDialog#PurchaseReturnEntry QFrame#totalsStrip QLabel[nexRole="stripCap"]{color:{{text.muted}};font-size:11px}
QDialog#PurchaseReturnEntry QFrame#totalsStrip QLabel[nexRole="stripValue"]{color:{{text}}}
QDialog#PurchaseReturnEntry QFrame#totalsStrip QLabel[nexRole="stripValueStrong"]{color:{{text}};font-weight:bold;font-size:15px}
QDialog#PurchaseReturnEntry QFrame#totalsStrip QLabel[nexTone="good"]{color:{{success}}}
QDialog#PurchaseReturnEntry QFrame#totalsStrip QLabel[nexTone="warn"]{color:{{warning}}}
QDialog#PurchaseReturnEntry QFrame#totalsStrip QLabel[nexTone="bad"]{color:{{danger}}}
QDialog#PurchaseReturnEntry QFrame#totalsStrip QLabel[nexTone="muted"]{color:{{text.muted}}}
QDialog#PurchaseReturnEntry QFrame#totalsStrip QLabel[nexTone="info"]{color:{{info}}}
QDialog#PurchaseReturnEntry QFrame#outcomeLegend{border:1px solid {{border}};background:{{border}}}
QDialog#PurchaseReturnEntry QFrame#outcomeLegend QLabel{padding:5px 8px;background:{{surface}};color:{{text}}}
QDialog#PurchaseReturnEntry QFrame#outcomeLegend QLabel[nexRole="legendHead"]{background:{{surface.alt}};color:{{text}};font-weight:bold}
QDialog#PurchaseReturnEntry QFrame#outcomeLegend QLabel[nexRole="legendName"]{font-weight:bold}
QDialog#PurchaseReturnEntry QFrame#warnStrip QLabel[nexRole="issuePill"]{font-size:10px;font-weight:bold;border-radius:8px;padding:2px 6px;color:{{on.primary}};background:{{warning}}}
QDialog#PurchaseReturnEntry QFrame#warnStrip QLabel[nexRole="issuePill"][nexTone="refuse"]{background:{{danger}}}
QDialog#PurchaseReturnEntry QFrame#warnStrip QLabel[nexRole="issueCode"]{font-family:monospace;font-weight:bold;font-size:11px;color:{{warning}}}
QDialog#PurchaseReturnEntry QFrame#warnStrip QLabel[nexRole="issueCode"][nexTone="refuse"]{color:{{danger}}}
QDialog#PurchaseReturnEntry QFrame#warnStrip QLabel[nexRole="issueText"]{color:{{text}}}
QDialog#PurchaseReturnEntry QFrame#warnStrip QCheckBox#chkOverride{color:{{text.muted}}}
QDialog#SupplierDuesPage QLabel#lblStatus{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:{{warning}};background:{{warning.bg}}}
QDialog#SupplierDuesPage QLabel#lblStatus[nexTone="clear"]{color:{{success}};background:{{success.bg}}}
QDialog#SupplierDuesPage QLabel[nexRole="sectionTitle"]{color:{{primary}};font-weight:bold;font-size:12px}
QDialog#SupplierDuesPage QLabel[nexRole="sectionHint"]{color:{{text.muted}};font-family:monospace;font-size:10px}
QDialog#SupplierDuesPage QLabel#lblHint{color:{{text.muted}}}
QDialog#SupplierDuesPage QFrame#settlePanel{background:{{surface.alt}};border:1px solid {{border}};border-radius:8px}
QDialog#SupplierDuesPage QFrame#settlePanel QLineEdit#txtAmount:enabled{border:1px solid {{primary}}}
QDialog#SupplierDuesPage QFrame#previewPanel QLabel[nexRole="previewDr"],QDialog#SupplierDuesPage QFrame#previewPanel QLabel[nexRole="previewCr"]{font-family:monospace;font-size:11px;color:{{text}}}
QDialog#SupplierDuesPage QFrame#previewPanel QLabel[nexRole="previewAmount"]{font-family:monospace;font-size:11px;font-weight:bold;color:{{text}}}
QDialog#SupplierDuesPage QFrame#previewPanel QLabel[nexRole="previewNote"]{color:{{text.muted}};font-size:11px}
QDialog#SupplierDuesPage QFrame#previewPanel QLabel#lblCashNote{color:{{info}};font-size:11px}
QDialog#SupplierDuesPage QFrame#previewPanel QLabel#lnkReceipt{color:{{primary}};font-size:11px}
QDialog#SupplierDuesPage QFrame#totalsStrip QLabel[nexRole="stripCap"]{color:{{text.muted}};font-size:11px}
QDialog#SupplierDuesPage QFrame#totalsStrip QLabel[nexRole="stripValue"]{color:{{text}}}
QDialog#SupplierDuesPage QFrame#totalsStrip QLabel[nexRole="stripValueStrong"]{color:{{text}};font-weight:bold;font-size:15px}
QDialog#SupplierDuesPage QFrame#totalsStrip QLabel[nexTone="good"]{color:{{success}}}
QDialog#SupplierDuesPage QFrame#totalsStrip QLabel[nexTone="warn"]{color:{{warning}}}
QDialog#SupplierDuesPage QFrame#totalsStrip QLabel[nexTone="bad"]{color:{{danger}}}
QDialog#SupplierDuesPage QFrame#totalsStrip QLabel[nexTone="muted"]{color:{{text.muted}}}
QDialog#SupplierDuesPage QFrame#totalsStrip QLabel[nexTone="info"]{color:{{info}}}
QDialog#ShortageCloseDialog QLabel#lblDialogTitle{color:{{text}};font-weight:bold;font-size:13px}
QDialog#ShortageReceiptEntry QLabel#lblStatus{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:{{warning}};background:{{warning.bg}}}
QDialog#ShortageReceiptEntry QLabel#lblStatus[nexTone="clear"]{color:{{success}};background:{{success.bg}}}
QDialog#ShortageReceiptEntry QLabel#lblStatus[nexTone="posted"]{color:{{primary}};background:{{primary.soft}}}
QDialog#ShortageReceiptEntry QLabel#lblStatus[nexTone="cancelled"]{color:{{danger}};background:{{danger.bg}}}
QDialog#ShortageReceiptEntry QLabel[nexRole="sectionTitle"]{color:{{primary}};font-weight:bold;font-size:12px}
QDialog#ShortageReceiptEntry QLabel[nexRole="sectionHint"]{color:{{text.muted}};font-family:monospace;font-size:10px}
QDialog#ShortageReceiptEntry QLineEdit:read-only{background:{{surface.alt}};color:{{text.muted}}}
QDialog#ShortageReceiptEntry QLabel#lblHint{color:{{text.muted}}}
QDialog#ShortageReceiptEntry QDialog#PurchaseAllocDialog{background:{{surface}}}
QDialog#ShortageReceiptEntry QFrame#totalsStrip QLabel[nexRole="stripCap"]{color:{{text.muted}};font-size:11px}
QDialog#ShortageReceiptEntry QFrame#totalsStrip QLabel[nexRole="stripValue"]{color:{{text}}}
QDialog#ShortageReceiptEntry QFrame#totalsStrip QLabel[nexRole="stripValueStrong"]{color:{{text}};font-weight:bold;font-size:15px}
QDialog#ShortageReceiptEntry QFrame#totalsStrip QLabel[nexTone="good"]{color:{{success}}}
QDialog#ShortageReceiptEntry QFrame#totalsStrip QLabel[nexTone="warn"]{color:{{warning}}}
QDialog#ShortageReceiptEntry QFrame#totalsStrip QLabel[nexTone="bad"]{color:{{danger}}}
QDialog#ShortageReceiptEntry QFrame#totalsStrip QLabel[nexTone="muted"]{color:{{text.muted}}}
QDialog#PurchaseOrderEntry QLabel#lblAudit{color:{{text.muted}};font-size:11px;padding:5px}
QDialog#PurchaseOrderEntry QLabel#lblRevision,QDialog#PurchaseOrderEntry QLabel#lblApproval{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:{{text.muted}};background:{{surface.alt}}}
QDialog#PurchaseOrderEntry QLabel#lblRevision{color:{{info}};background:{{info.bg}}}
QDialog#PurchaseOrderEntry QLabel#lblApproval[nexTone="awaiting"]{color:{{warning}};background:{{warning.bg}}}
QDialog#PurchaseOrderEntry QLabel#lblApproval[nexTone="approved"]{color:{{success}};background:{{success.bg}}}
QDialog#PurchaseOrderEntry QLabel#lblApproval[nexTone="rejected"]{color:{{danger}};background:{{danger.bg}}}
QDialog#PurchaseOrderEntry QFrame#frameQuick QToolButton{border:1px solid {{border}};border-radius:6px;padding:3px 8px;background:{{surface}}}
QDialog#PurchaseOrderEntry QFrame#frameQuick QToolButton:hover{background:{{surface.alt}}}
QDialog#PurchaseOrderEntry QFrame#frameQuick QToolButton:disabled{background:{{surface.alt}}}
QDialog#PartyOutstandingEntry,QWidget QDialog#PartyOutstandingEntry{background-color:#F7F7F7}
QDialog#PartyOutstandingEntry QLabel#poTitle{color:{{text}};font-size:19px;font-weight:800}
QDialog#PartyOutstandingEntry QLabel#poContext{color:{{text.muted}};font-size:11px}
QDialog#PartyOutstandingEntry QLabel#poYear{background:#E8EEFC;color:{{info}};font-size:11px;font-weight:600;border-radius:9px;padding:2px 9px}
QDialog#PartyOutstandingEntry QFrame#poTabStrip{background:transparent;border:none;border-bottom:1px solid #E0E0E0}
QDialog#PartyOutstandingEntry QTabBar#poTabs{background:transparent}
QDialog#PartyOutstandingEntry QTabBar#poTabs::tab{background:transparent;color:{{text.muted}};border:none;border-bottom:2px solid transparent;padding:5px 14px 6px 14px;margin-right:3px;font-size:13px;font-weight:600}
QDialog#PartyOutstandingEntry QTabBar#poTabs::tab:hover{color:{{text}};background:transparent}
QDialog#PartyOutstandingEntry QTabBar#poTabs::tab:selected{color:{{primary}};border-bottom:2px solid {{primary}};background:transparent}
QDialog#PartyOutstandingEntry QTabWidget#poBody::pane{border:none;background:transparent;top:0px}
QDialog#PartyOutstandingEntry QFrame#poStrip{background:{{surface}};border:1px solid #E0E0E0;border-radius:4px}
QDialog#PartyOutstandingEntry QLabel[nexRole="poFieldLabel"]{color:#6D6D6D;font-size:12px}
QDialog#PartyOutstandingEntry QLabel[nexRole="poRequired"]{color:{{danger}};font-size:12px}
QDialog#PartyOutstandingEntry QLabel[nexRole="poStripHint"]{color:#7A7A7A;font-size:11px}
QDialog#PartyOutstandingEntry QFrame#poStrip QCheckBox{font-size:12px;spacing:5px}
QDialog#PartyOutstandingEntry QPushButton[poKeys="true"]{min-height:18px}
QDialog#PartyOutstandingEntry QPushButton[poKeys="true"] QLabel#btnText{color:{{text}};font-size:12px;background:transparent}
QDialog#PartyOutstandingEntry QPushButton[poKeys="true"] QLabel#btnKey{color:#8A8A8A;font-size:10px;background:transparent}
QDialog#PartyOutstandingEntry QPushButton[poKeys="true"][nexRole="primary"] QLabel#btnText{color:{{on.primary}};font-weight:bold}
QDialog#PartyOutstandingEntry QPushButton[poKeys="true"][nexRole="primary"] QLabel#btnKey{color:{{primary.soft.border}}}
QDialog#PartyOutstandingEntry QPushButton[poKeys="true"] QLabel#btnText:disabled,QDialog#PartyOutstandingEntry QPushButton[poKeys="true"] QLabel#btnKey:disabled{color:#A8A8A8}
QDialog#PartyOutstandingEntry QLabel#poMoreSummary{color:{{text.muted}};font-size:12px;padding:0px 10px}
QDialog#PartyOutstandingEntry QLabel#poError{background:#FBECEB;color:#8B1E17;border:1px solid #EFB9B5;border-radius:3px;padding:3px 10px;font-size:12px}
QDialog#PartyOutstandingEntry QLabel#poHint{background:#EEF3FB;color:#1F4A8C;border:1px solid #C3D4EF;border-radius:3px;padding:3px 10px;font-size:12px}
QDialog#PartyOutstandingEntry QLabel#poBanner{background:#FFF8E1;color:#6D4C00;border:1px solid #F0D9A0;border-radius:3px;padding:3px 10px;font-size:12px}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"],QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"]:hover,QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"]:pressed{background:{{surface}};border:1px solid #E0E0E0;border-left:4px solid {{primary}};border-radius:4px;padding:0px;text-align:left}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"][poShortcut="true"]:hover{background:#FBFBFB;border-color:#D2D2D2}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"][nexTone="credit"]{border-left-color:#1C7A35}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"][nexTone="danger"]{border-left-color:#B42318}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"][nexTone="orange"]{border-left-color:#C2410C}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"][nexTone="amber"]{border-left-color:#B26B00}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"][nexTone="info"]{border-left-color:#1F4FD8}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"][nexTone="teal"]{border-left-color:#0F766E}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"] QLabel#tileHeading{color:#6B6B6B;font-size:10px;font-weight:600;background:transparent}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"] QLabel#tileValue{color:{{primary}};font-size:19px;font-weight:800;background:transparent}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"] QLabel#tileValue[nexTone="credit"]{color:#1C7A35}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"] QLabel#tileValue[nexTone="danger"]{color:#B42318}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"] QLabel#tileValue[nexTone="orange"]{color:#C2410C}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"] QLabel#tileValue[nexTone="amber"]{color:#B26B00}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"] QLabel#tileValue[nexTone="info"]{color:#1F4FD8}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"] QLabel#tileValue[nexTone="teal"]{color:#0F766E}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"] QLabel#tileCaption{color:#7A7A7A;font-size:10px;background:transparent}
QDialog#PartyOutstandingEntry QFrame[nexRole="poSectionHead"]{background:transparent;border:none;border-bottom:1px solid #E0E0E0}
QDialog#PartyOutstandingEntry QLabel[nexRole="poSectionTitle"]{color:{{primary}};font-size:11px;font-weight:800;background:transparent}
QDialog#PartyOutstandingEntry QLabel[nexRole="poSectionNote"]{color:#8A8A8A;font-family:"DejaVu Sans Mono", "Consolas", monospace;font-size:10px;background:transparent}
QDialog#PartyOutstandingEntry QLabel#poFootNote{color:#8A8A8A;font-size:10px;padding-top:3px}
QDialog#PartyOutstandingEntry QSplitter#poSplit::handle{background:transparent}
QDialog#PartyOutstandingEntry QFrame[nexRole="poGridCard"]{background:{{surface}};border:1px solid #D8D8D8;border-radius:3px}
QDialog#PartyOutstandingEntry QLabel[nexRole="poEmpty"]{color:#7A7A7A;font-size:13px;background:transparent}
PartyOutstandingGrid{background-color:{{surface}};border:none;color:{{text}};font-size:12px;qproperty-unit:16;qproperty-rowHeight:26;qproperty-cellPadding:6;qproperty-strongWeight:700;qproperty-pillFontPx:9;qproperty-toneAccent:{{primary}};qproperty-toneCredit:#1C7A35;qproperty-toneDanger:#B42318;qproperty-toneAmber:#B26B00;qproperty-toneOrange:#C2410C;qproperty-toneInfo:#1F4FD8;qproperty-toneTeal:#0F766E;qproperty-toneMuted:#8A8A8A;qproperty-pillNeutralBg:#EEEEEE;qproperty-pillNeutralFg:#555555;qproperty-pillDangerBg:#FDE4E1;qproperty-pillCreditBg:#E1F4E6;qproperty-pillAmberBg:#FFF1D6;qproperty-pillAmberFg:#8A5300;qproperty-pillOrangeBg:#FFE8D9;qproperty-pillSalesBg:#E3ECFA;qproperty-pillSalesFg:#1F4A8C;qproperty-pillPurchaseBg:#EFE6FA;qproperty-pillPurchaseFg:#5D2A8C;qproperty-pillInfoBg:#E8EEFC;qproperty-rowLine:#EEEEEE;qproperty-focusRowBg:{{primary.soft}};qproperty-focusRowBorder:{{primary.pressed.border}};qproperty-focusRowBar:{{primary}};qproperty-barFill:{{primary.pressed.border}};qproperty-barCreditFill:#9FD1AC}
PartyOutstandingGrid::item{border:none;padding:0px;background:transparent}
PartyOutstandingGrid QHeaderView{background-color:#ECEAEA}
PartyOutstandingGrid QHeaderView::section:horizontal{background-color:#ECEAEA;color:#333333;font-size:11px;font-weight:bold;padding:6px 6px;border:none;border-bottom:1px solid #D0D0D0}
PartyOutstandingGrid QHeaderView::section:horizontal:hover{background-color:#E2DEDE}
PartyOutstandingGrid[nexRole="poTotals"]{background-color:#E4E2E2;font-weight:bold;border:none;qproperty-rowLine:#E4E2E2;qproperty-topLine:#CFCFCF}
QDialog#PartyOutstandingEntry QScrollArea#poCardScroll,QDialog#PartyOutstandingEntry QWidget#poCardBody{background:transparent;border:none}
QDialog#PartyOutstandingEntry QFrame#poFacts{background:{{surface}};border:1px solid #E0E0E0;border-radius:4px}
QDialog#PartyOutstandingEntry QLabel[nexRole="poFactCap"]{color:#7A7A7A;font-size:9px;font-weight:600;background:transparent}
QDialog#PartyOutstandingEntry QLabel[nexRole="poFactVal"]{color:{{text}};font-size:12px;background:transparent}
QDialog#PartyOutstandingEntry QLabel[nexRole="poPartyHead"]{color:{{text}};font-size:12px;font-weight:bold;background:transparent}
QDialog#PartyOutstandingEntry QLabel[nexRole="poChipInfo"]{background:#E8EEFC;color:#1F4FD8;font-size:9px;font-weight:bold;border-radius:7px;padding:1px 7px}
QDialog#PartyOutstandingEntry QLabel[nexRole="poAgeLabel"]{color:#5F5F5F;font-size:11px}
QDialog#PartyOutstandingEntry QLabel[nexRole="poAgeAmount"]{color:{{text}};font-size:11px}
QDialog#PartyOutstandingEntry QProgressBar[nexRole="poAgeBar"]{background:#F0EEEE;border:none;border-radius:2px;min-height:12px;max-height:12px}
QDialog#PartyOutstandingEntry QProgressBar[nexRole="poAgeBar"]::chunk{background:{{primary.soft.border}};border-radius:2px}
QDialog#PartyOutstandingEntry QProgressBar[nexRole="poAgeBar"][poBucket="1"]::chunk{background:{{primary.pressed.border}}}
QDialog#PartyOutstandingEntry QProgressBar[nexRole="poAgeBar"][poBucket="2"]::chunk{background:#B26B00}
QDialog#PartyOutstandingEntry QProgressBar[nexRole="poAgeBar"][poBucket="3"]::chunk{background:#C2410C}
QDialog#PartyOutstandingEntry QProgressBar[nexRole="poAgeBar"][poBucket="4"]::chunk{background:#B42318}
QDialog#PartyOutstandingEntry QFrame#poNetBlock{background:transparent;border:none;border-top:1px solid #E2E2E2}
QDialog#PartyOutstandingEntry QLabel[nexRole="poNetMuted"]{color:#8A8A8A;font-size:12px;background:transparent}
QDialog#PartyOutstandingEntry QLabel[nexRole="poNetCredit"]{color:#1C7A35;font-size:12px;background:transparent}
QDialog#PartyOutstandingEntry QLabel[nexRole="poNetTotalLabel"]{color:{{text}};font-size:12px;font-weight:800;background:transparent}
QDialog#PartyOutstandingEntry QLabel[nexRole="poNetTotal"]{color:{{text}};font-size:17px;font-weight:800;background:transparent}
QDialog#PartyOutstandingEntry QLabel[nexRole="poNetTotal"][nexTone="accent"]{color:{{primary}}}
QDialog#PartyOutstandingEntry QLabel[nexRole="poNetTotal"][nexTone="credit"]{color:#1C7A35}
QDialog#PartyOutstandingEntry QFrame#poPdcItem{background:#E9EFFD;border:none;border-radius:3px}
QDialog#PartyOutstandingEntry QLabel[nexRole="poPdcText"]{color:#1F4FD8;font-size:12px;font-weight:600;background:transparent}
QDialog#PartyOutstandingEntry QLabel[nexRole="poPdcNote"]{color:#7A7A7A;font-size:11px;background:transparent}
QDialog#PartyOutstandingEntry QLabel#poDueOn{background:#E8EEFC;color:#1F4FD8;font-size:9px;font-weight:bold;border-radius:7px;padding:1px 8px}
QDialog#PartyOutstandingEntry QPushButton#poLinkButton,QDialog#PartyOutstandingEntry QPushButton#poLinkButton:hover,QDialog#PartyOutstandingEntry QPushButton#poLinkButton:focus{background:transparent;border:none;padding:0px 2px;color:{{text}};font-size:12px;font-weight:600;text-decoration:underline}
QDialog#PartyOutstandingEntry QFrame#poSegmented{background:{{surface}};border:1px solid #C9C9C9;border-radius:4px}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poSegment"],QDialog#PartyOutstandingEntry QPushButton[nexRole="poSegment"]:hover,QDialog#PartyOutstandingEntry QPushButton[nexRole="poSegment"]:focus{background:{{surface}};color:{{text}};border:none;border-right:1px solid #D6D6D6;border-radius:0px;padding:3px 12px;font-size:12px;font-weight:normal}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poSegment"][poLast="true"]{border-right:none}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poSegment"]:checked{background:{{primary}};color:{{on.primary}}}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poSegment"]:disabled{background:{{surface}};color:#B0B0B0}
QDialog#PartyOutstandingEntry QFrame#poOverdueLump{background:#FFF7F6;border:1px solid #EFB9B5;border-left:4px solid #B42318;border-radius:4px}
QDialog#PartyOutstandingEntry QLabel#poLumpHead{color:{{text}};font-size:12px;background:transparent}
QDialog#PartyOutstandingEntry QLabel#poLumpAmount{color:#B42318;font-size:17px;font-weight:bold;background:transparent}
QDialog#PartyOutstandingEntry QLabel#poLumpBills{color:#8A8A8A;font-size:11px;background:transparent}
QDialog#PartyOutstandingEntry QScrollArea#poCalScroll,QDialog#PartyOutstandingEntry QWidget#poCalBody{background:transparent;border:none}
QDialog#PartyOutstandingEntry QLabel[nexRole="poCalHead"]{color:#6B6B6B;font-size:10px;font-weight:bold;background:transparent}
QDialog#PartyOutstandingEntry QFrame[nexRole="poCalDay"],QDialog#PartyOutstandingEntry QPushButton[nexRole="poCalDay"],QDialog#PartyOutstandingEntry QPushButton[nexRole="poCalDay"]:hover{background:{{surface}};border:1px solid #E3E3E3;border-radius:3px;padding:0px;text-align:left}
QDialog#PartyOutstandingEntry QFrame[nexRole="poCalDay"][poToday="true"],QDialog#PartyOutstandingEntry QPushButton[nexRole="poCalDay"][poToday="true"]{border-color:{{primary}}}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poCalDay"][poShade="1"]{background:rgba(15, 118, 110, 0.18)}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poCalDay"][poShade="2"]{background:rgba(15, 118, 110, 0.31)}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poCalDay"][poShade="3"]{background:rgba(15, 118, 110, 0.45)}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poCalDay"][poShade="4"]{background:rgba(15, 118, 110, 0.60)}
QDialog#PartyOutstandingEntry QPushButton[nexRole="poCalDay"]:focus{border:2px solid #0F766E}
QDialog#PartyOutstandingEntry QLabel[nexRole="poCalDate"]{color:#6B6B6B;font-size:10px;font-weight:bold;background:transparent}
QDialog#PartyOutstandingEntry QLabel[nexRole="poCalAmount"]{color:{{text}};font-size:12px;font-weight:bold;background:transparent}
QDialog#PartyOutstandingEntry QLabel[nexRole="poCalBills"]{color:{{text}};font-size:10px;background:transparent}
QDialog#PartyOutstandingEntry QLabel[nexRole="poCalDate"][poShade="3"],QDialog#PartyOutstandingEntry QLabel[nexRole="poCalDate"][poShade="4"]{color:#E6F2F1}
QDialog#PartyOutstandingEntry QLabel[nexRole="poCalAmount"][poShade="3"],QDialog#PartyOutstandingEntry QLabel[nexRole="poCalAmount"][poShade="4"],QDialog#PartyOutstandingEntry QLabel[nexRole="poCalBills"][poShade="3"],QDialog#PartyOutstandingEntry QLabel[nexRole="poCalBills"][poShade="4"]{color:#FFFFFF}
QDialog#PartyOutstandingEntry QFrame#poFooter{background:transparent;border:none;border-top:1px solid #E0E0E0}
QDialog#PartyOutstandingEntry QLabel#poKeyHints{color:#6B6B6B;font-size:11px;background:transparent}
QDialog#PartyOutstandingMore{background-color:{{surface}};font-size:13px}
QDialog#PartyOutstandingMore QLabel#moreHead{color:{{primary}};font-size:13px;font-weight:800;padding:9px 14px;border-bottom:1px solid #E5E5E5}
QDialog#PartyOutstandingMore QLabel[nexRole="moreNote"]{color:#7A7A7A;font-size:11px}
QDialog#PartyOutstandingMore QFrame#moreFoot{border:none;border-top:1px solid #E5E5E5}
QDialog#PartyOutstandingHistory{background-color:#F7F7F7}
QDialog#PartyOutstandingHistory QLabel#historyHead{color:{{text}};font-size:12px;font-weight:bold;padding:2px 0px 4px 0px}
QDialog#PartyOutstandingHistory QLabel#historyHint{color:#1F4A8C;font-size:12px}
QDialog#PartyOutstandingHistory QLabel#historyWarning{color:#B26B00;font-size:12px}
QDialog#PartyOutstandingHistory QFrame[nexRole="poGridCard"]{background:{{surface}};border:1px solid #D8D8D8;border-radius:3px}
QDialog#PartyOutstandingHistory QPushButton[poKeys="true"] QLabel#btnText{color:{{text}};font-size:12px;background:transparent}
QDialog#PartyOutstandingHistory QPushButton[poKeys="true"] QLabel#btnKey{color:#8A8A8A;font-size:10px;background:transparent}
QDialog#AuditLogsEntry QLabel#lblSubtitle{color:{{text.muted}};font-size:12px}
QDialog#AuditLogsEntry QLabel#lblCount{color:{{text.muted}};font-size:12px;padding-left:6px}
QDialog#AuditLogsEntry QFrame#frameFilters{background:{{surface}};border:1px solid {{border}};border-radius:6px}
QDialog#AuditLogsEntry QLabel[nexRole="alCap"]{color:{{text.muted}};font-size:11px;font-weight:bold}
QDialog#AuditLogsEntry QPushButton[nexRole="alPreset"]{padding:5px 12px;min-width:0px;border:1px solid {{border}};border-radius:0px;background:{{surface}};color:{{text}};font-size:11px;font-weight:normal}
QDialog#AuditLogsEntry QPushButton[nexRole="alPreset"]:hover{background:{{primary.soft}};border-color:{{primary.soft.border}}}
QDialog#AuditLogsEntry QPushButton[nexRole="alPreset"][nexTone="active"]{background:{{primary}};border-color:{{primary.pressed.border}};color:{{on.primary}};font-weight:bold}
QDialog#AuditLogsEntry QLabel#lblFilterNote{color:{{danger}};font-size:11px;font-weight:bold}
QDialog#AuditLogsEntry NexDateEdit[nexTone="danger"] QLineEdit{border:1px solid {{danger}}}
QDialog#AuditLogsEntry QFrame#frameError{background:{{danger.bg}};border:1px solid {{danger}};border-radius:4px}
QDialog#AuditLogsEntry QLabel#lblError{color:{{danger}};font-weight:bold}
QDialog#AuditLogsEntry QLabel#lblErrorDetail{color:{{text.muted}};font-size:10px}
QDialog#AuditLogsEntry QLabel#lblShowing,QDialog#AuditLogsEntry QLabel#lblPage{color:{{text.muted}};font-size:12px}
QDialog#AuditLogsEntry QPushButton#btnPrevPage,QDialog#AuditLogsEntry QPushButton#btnNextPage{min-width:0px;padding:3px 10px;font-weight:bold}
QDialog#AuditLogsEntry QLabel#auditNew,QDialog#AuditLogsEntry QLabel#auditUpdate,QDialog#AuditLogsEntry QLabel#auditApprove,QDialog#AuditLogsEntry QLabel#auditCancel,QDialog#AuditLogsEntry QLabel#auditNeutral,QDialog#AuditEventDialog QLabel#auditBadge{padding:1px 7px;border:1px solid {{border}};border-radius:2px;font-size:10px;font-weight:bold}
QDialog#AuditLogsEntry QLabel#auditNew,QDialog#AuditEventDialog QLabel#auditBadge[nexTone="new"]{background:{{success.bg}};color:{{success}};border-color:#c4dfc9}
QDialog#AuditLogsEntry QLabel#auditUpdate,QDialog#AuditEventDialog QLabel#auditBadge[nexTone="update"]{background:{{warning.bg}};color:{{warning}};border-color:#e8d6a8}
QDialog#AuditLogsEntry QLabel#auditApprove,QDialog#AuditEventDialog QLabel#auditBadge[nexTone="approve"]{background:{{info.bg}};color:{{info}};border-color:#bfd8f2}
QDialog#AuditLogsEntry QLabel#auditCancel,QDialog#AuditEventDialog QLabel#auditBadge[nexTone="cancel"]{background:{{danger.bg}};color:{{danger}};border-color:#e8c5c2}
QDialog#AuditLogsEntry QLabel#auditNeutral,QDialog#AuditEventDialog QLabel#auditBadge[nexTone="neutral"]{background:{{surface.alt}};color:{{text}}}
QDialog#AuditLogsEntry QLabel#userMuted{color:{{text.muted}}}
QDialog#AuditLogsEntry QLabel#screenId{color:{{text.muted}};font-family:"Consolas", "Courier New", monospace;font-size:11px}
QDialog#AuditLogsEntry QLabel#cellMono{color:{{text}};font-family:"Consolas", "Courier New", monospace;font-size:12px}
QDialog#AuditLogsEntry QLabel#diffToggle{color:{{primary}};font-weight:bold}
QDialog#AuditLogsEntry QLabel#noDiff,QDialog#AuditLogsEntry QLabel#stateCell{color:{{text.muted}}}
QDialog#AuditLogsEntry QFrame#auditInlineDetail{background:{{surface.alt}};border:none}
QDialog#AuditLogsEntry QTableWidget#tblInlineDiff{background:{{surface}};border:1px solid {{border}}}
QDialog#AuditLogsEntry QLabel#lblDetailMeta{color:{{text.muted}};font-size:11px}
QDialog#AuditLogsEntry QLabel#diffField,QDialog#AuditEventDialog QLabel#diffField{color:{{text}};font-weight:bold}
QDialog#AuditLogsEntry QLabel#diffOld,QDialog#AuditEventDialog QLabel#diffOld{color:{{danger}};font-family:"Consolas", "Courier New", monospace;font-size:12px}
QDialog#AuditLogsEntry QLabel#diffNew,QDialog#AuditEventDialog QLabel#diffNew{color:{{success}};font-family:"Consolas", "Courier New", monospace;font-size:12px;font-weight:bold}
QDialog#AuditLogsEntry QLabel#diffValue,QDialog#AuditEventDialog QLabel#diffValue{color:{{text}};font-family:"Consolas", "Courier New", monospace;font-size:12px}
QDialog#AuditEventDialog{background:{{surface}}}
QDialog#AuditEventDialog QLabel#lblEventTitle{font-size:15px;font-weight:bold;color:{{text}}}
QDialog#AuditEventDialog QLabel#lblEventId,QDialog#AuditEventDialog QLabel#kvScreenId{color:{{text.muted}};font-family:"Consolas", "Courier New", monospace;font-size:11px}
QDialog#AuditEventDialog QLabel#kvKey{color:{{text.muted}};font-size:11px;font-weight:bold}
QDialog#AuditEventDialog QLabel#kvValue{color:{{text}}}
QDialog#AuditEventDialog QLabel#lblSectionTitle{color:{{text}};font-weight:bold;padding:4px 0px;border-bottom:1px solid {{border}}}
QDialog#AuditEventDialog QLabel#lblEventHint,QDialog#AuditEventDialog QLabel#lblEventEmpty{color:{{text.muted}};font-size:11px}
QDialog#AuditEventDialog QTableWidget#tblEventDiff{border:1px solid {{border}}}
QDialog#AccountDaySummaryEntry QLabel[nexRole="dsMuted"]{color:{{text.muted}};font-size:12px}
QDialog#AccountDaySummaryEntry QLabel[nexRole="dsCap"]{color:{{text.muted}};font-size:11px;font-weight:bold}
QDialog#AccountDaySummaryEntry QFrame#frameStrip{background:{{surface}};border:1px solid {{border}};border-radius:6px}
QDialog#AccountDaySummaryEntry QToolButton#btnPrevDay,QDialog#AccountDaySummaryEntry QToolButton#btnNextDay{padding:3px 7px;border:1px solid {{border}};border-radius:4px;background:{{surface}};color:{{text}}}
QDialog#AccountDaySummaryEntry QToolButton#btnPrevDay:hover,QDialog#AccountDaySummaryEntry QToolButton#btnNextDay:hover{background:{{primary.soft}};border-color:{{primary.soft.border}}}
QDialog#AccountDaySummaryEntry QLabel#lblCheckError[nexTone="danger"]{color:{{danger}};font-weight:bold}
QDialog#AccountDaySummaryEntry QPushButton#btnDrafts[nexTone="active"],QDialog#AccountDaySummaryEntry QPushButton#btnLegs[nexTone="active"]{background:{{primary.soft}};border:1px solid {{primary.soft.border}};color:{{primary}};font-weight:bold}
QDialog#AccountDaySummaryEntry QFrame#frameVouchersError{background:{{danger.bg}};border:1px solid {{danger}};border-radius:4px}
QDialog#AccountDaySummaryEntry QLabel#lblVouchersError{color:{{danger}};font-weight:bold}
QDialog#AccountDaySummaryEntry QLabel#lblVouchersErrorDetail{color:{{text.muted}};font-size:10px}
QDialog#AccountDaySummaryEntry QLabel#lblVouchersFoot,QDialog#AccountDaySummaryEntry QLabel#lblDraftNote{color:{{text.muted}};font-size:12px}
QDialog#AccountDaySummaryEntry QLabel#lblVouchersTotal{color:{{text}};font-weight:bold}
QDialog#AccountDaySummaryEntry QTreeWidget#treeVouchers{background-color:{{table.row}};alternate-background-color:{{table.row.alt}};border:1px solid #CBD0D7;color:{{text}};outline:0;selection-background-color:{{table.selected}};selection-color:{{table.selected.fg}}}
QDialog#AccountDaySummaryEntry QTreeWidget#treeVouchers::item{padding:0px 6px;min-height:26px;border:none}
QDialog#AccountDaySummaryEntry QTreeWidget#treeVouchers::item:selected{background-color:{{table.selected}};color:{{table.selected.fg}}}
QDialog#AccountDaySummaryEntry QLabel#dbChipSales,QDialog#AccountDaySummaryEntry QLabel#dbChipReceipt,QDialog#AccountDaySummaryEntry QLabel#dbChipPayment,QDialog#AccountDaySummaryEntry QLabel#dbChipContra,QDialog#AccountDaySummaryEntry QLabel#dbChipJournal,QDialog#AccountDaySummaryEntry QLabel#dbChipNote,QDialog#AccountDaySummaryEntry QLabel#dbChipPurchase,QDialog#AccountDaySummaryEntry QLabel#dbChipStock,QDialog#AccountDaySummaryEntry QLabel#dbChipNeutral,QDialog#AccountDaySummaryEntry QLabel#dbChipReversal{padding:1px 8px;border-radius:8px;font-size:10px;font-weight:bold}
QDialog#AccountDaySummaryEntry QLabel#dbChipSales,QDialog#AccountDaySummaryEntry QLabel#dbChipContra{background:{{info.bg}};color:{{info}}}
QDialog#AccountDaySummaryEntry QLabel#dbChipReceipt{background:{{success.bg}};color:{{success}}}
QDialog#AccountDaySummaryEntry QLabel#dbChipPayment{background:{{danger.bg}};color:{{danger}}}
QDialog#AccountDaySummaryEntry QLabel#dbChipJournal{background:#ede9fe;color:#6d28d9}
QDialog#AccountDaySummaryEntry QLabel#dbChipNote{background:#dcf3f0;color:#0f766e}
QDialog#AccountDaySummaryEntry QLabel#dbChipPurchase{background:{{warning.bg}};color:{{warning}}}
QDialog#AccountDaySummaryEntry QLabel#dbChipStock,QDialog#AccountDaySummaryEntry QLabel#dbChipNeutral{background:#f1f3f5;color:#4b5563}
QDialog#AccountDaySummaryEntry QLabel#dbChipReversal{background:{{danger}};color:{{on.primary}}}
QDialog#AccountDaySummaryEntry QLabel#rowCancelled{color:#9ca3af;text-decoration:line-through}
QDialog#AccountDaySummaryEntry QLabel#rowReversal{color:#4b5563}
QDialog#AccountDaySummaryEntry QLabel#rowDraftNum{color:#9ca3af}
QDialog#AccountDaySummaryEntry QLabel#draftTag{color:{{warning}};font-style:italic;font-size:10px}
QDialog#AccountDaySummaryEntry QLabel#mutedCell{color:{{text.muted}}}
QDialog#AccountDaySummaryEntry QLabel#rowLeg{color:#4b5563;font-size:12px}
QDialog#AccountDaySummaryEntry QLabel#legRole{color:{{text.muted}};font-size:11px}
QDialog#AccountDaySummaryEntry QLabel#legToggle{color:{{text.muted}};font-weight:bold}
QDialog#AccountDaySummaryEntry QLabel#emptyState{color:{{text.muted}}}
QDialog#AccountDaySummaryEntry QLabel#tenderNone{color:{{danger}}}
QDialog#MasterTemplateEntry QScrollArea#scrollForm{background:{{surface}};border:1px solid {{border}};border-radius:6px}
QDialog#MasterTemplateEntry QWidget#formBody{background:{{surface}}}
QDialog#MasterTemplateEntry QLabel#templateSection{background:{{surface.alt}};border:1px solid {{border}};color:{{text.muted}};font-weight:bold;letter-spacing:0.5px;padding:5px 12px}
QDialog#MasterTemplateEntry QLabel[nexRole="fieldCaption"]{color:{{text}};padding-left:4px}
QDialog#MasterTemplateEntry QLabel#lblScope{background:{{primary.soft}};border:1px solid {{primary.soft.border}};border-radius:10px;color:{{primary}};font-weight:bold;padding:3px 12px}
QDialog#MasterTemplateEntry QLabel#lblStatus{color:{{text.muted}}}
QDialog#MasterTemplateEntry QLabel#lblStatus[nexTone="ok"]{color:{{success}};font-weight:bold}
QDialog#MasterTemplateEntry QLabel#lblStatus[nexTone="error"]{color:{{danger}};font-weight:bold}
QDialog#MasterTemplateEntry QCheckBox{spacing:8px}
QDialog#PurchaseAllocDialog[nexRole="allocPopup"]{background:{{surface}}}
QDialog#PurchaseAllocDialog QLabel#lblAllocSum{color:{{text}};font-weight:bold;font-size:12px}
QDialog#PurchaseAllocDialog QLabel#lblAllocSum[nexTone="good"]{color:{{success}}}
QDialog#PurchaseAllocDialog QLabel#lblAllocSum[nexTone="bad"]{color:{{danger}};font-weight:normal}
QDialog#PurchaseItemHistoryDialog QLabel#lblHistoryTitle{color:{{text}};font-size:14px;font-weight:bold;padding:2px 0 4px 0}
QDialog#PurchaseItemHistoryDialog QCheckBox{color:{{text}};font-size:12px;spacing:6px}
QDialog#PurchaseItemHistoryDialog QLabel#lblHistoryHint{color:{{text.muted}};font-size:11px;padding-top:4px}
QDialog#PurchaseTransportDialog QLineEdit,QDialog#PurchaseTransportDialog QComboBox{min-height:26px}
QDialog#PurchaseTransportDialog QPushButton#btnTransportClear{color:{{text.muted}};background:{{surface.alt}};border:1px solid {{border}}}
MenuWindow QFrame#moduleKeyBox{background:transparent;border:none;border-radius:6px;margin:3px 0px}
MenuWindow QFrame#moduleKeyBox:hover{background-color:{{primary.softer}}}
MenuWindow QFrame#moduleKeyBox[nexTone="open"]{background-color:{{primary.soft}}}
MenuWindow QFrame#moduleKeyBox QToolButton[class="menuButton"],MenuWindow QFrame#moduleKeyBox QToolButton[class="menuButton"]:hover,MenuWindow QFrame#moduleKeyBox QToolButton[class="menuButton"]:pressed,MenuWindow QFrame#moduleKeyBox QToolButton[class="menuButton"][popupMode="1"]:pressed{background:transparent;border:none;padding:2px 14px 0px 14px}
MenuWindow QFrame#moduleKeyBox QToolButton[class="menuButton"]:hover,MenuWindow QFrame#moduleKeyBox QToolButton[class="menuButton"]:pressed{color:{{primary}}}
MenuWindow QLabel#moduleKeyHint{color:{{text.muted}};background-color:transparent;border:none;border-radius:4px;font-size:9px;font-weight:600;padding:0px 6px;margin:0px 0px 3px 0px;min-height:13px;max-height:13px}
QDialog#PurchaseInvoiceEntry QFrame#frameFields QLabel[cap="true"]{color:{{text.muted}};padding-right:2px}
QDialog#PurchaseInvoiceEntry QFrame#frameFields QLineEdit,QDialog#PurchaseInvoiceEntry QFrame#frameFields QComboBox{padding-top:3px;padding-bottom:3px}
QDialog#PurchaseInvoiceEntry QWidget#framePills QLabel[nexRole="pill"]{font-size:11px;font-weight:bold;padding:2px 10px;border-radius:10px;background:{{surface}};border:1px solid {{border}};color:{{text}}}
QDialog#PurchaseInvoiceEntry QWidget#framePills QLabel[nexRole="pill"][nexTone="teal"]{background:{{success.bg}};color:{{success}};border:none;padding:3px 10px}
QDialog#PurchaseInvoiceEntry QWidget#framePills QLabel[nexRole="pill"][nexTone="warning"]{background:{{warning.bg}};color:{{warning}};border:none;padding:3px 10px}
QDialog#PurchaseInvoiceEntry QComboBox#cboSource{font-size:11px;font-weight:bold;padding:2px 6px 2px 10px;border-radius:10px;border:none;background:{{primary.soft}};color:{{primary}};min-height:16px}
QDialog#PurchaseInvoiceEntry QComboBox#cboSource::drop-down{border:none;width:14px}
QDialog#PurchaseInvoiceEntry QComboBox#cboSource:disabled{color:{{primary}}}
QDialog#PurchaseInvoiceEntry QLineEdit#txtTransport,QDialog#PurchaseInvoiceEntry QLineEdit#txtTransport:read-only{font-size:11px;font-weight:bold;padding:1px 8px;border-radius:10px;border:1px solid {{border}};background:{{surface}};color:{{text}};min-height:16px}
QDialog#PurchaseInvoiceEntry QLineEdit#txtTransport:disabled{color:{{text.muted}}}
QDialog#PurchaseInvoiceEntry NexTable#tblLines QHeaderView::section:horizontal{padding-top:1px;padding-bottom:1px}
QDialog#PurchaseInvoiceEntry NexTable#tblLines{qproperty-rowHeight:24}
QDialog#PurchaseInvoiceEntry QLabel#lblItemContext{padding:3px 12px}
QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel{background-color:transparent}
QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel[nexRole="totalCap"]{color:{{text.muted}};font-size:11px}
QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel#lblNetCap{font-weight:bold;letter-spacing:1px}
QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel[nexRole="netValue"]{color:{{text}};font-size:20px;font-weight:bold}
QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel[nexRole="totalValue"]{color:{{text}}}
QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel[nexRole="totalValue"][nexTone="muted"]{color:{{text.muted}}}
QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel[nexRole="totalMuted"]{color:{{text.muted}};font-size:11px}
QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel[nexRole="diffPill"],QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel[nexRole="itcPill"]{font-size:11px;font-weight:bold;padding:2px 8px;border-radius:9px}
QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel[nexTone="good"]{background:{{success.bg}};color:{{success}}}
QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel[nexTone="bad"]{background:{{danger.bg}};color:{{danger}}}
QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel[nexTone="warn"]{background:{{warning.bg}};color:{{warning}}}
QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLineEdit[nexRole="totalEdit"]{background:{{surface}};border:1px solid {{border}};border-radius:3px;padding:0px 4px;max-width:110px}
MenuWindow QToolBar{background-color:{{primary.soft}};border-bottom:1px solid {{primary.soft.border}}}
MenuWindow QFrame#moduleKeyBox:hover{background-color:{{primary.softer}}}
MenuWindow QFrame#moduleKeyBox[nexTone="open"]{background-color:{{surface}}}
MenuWindow QLabel#moduleKeyHint{background-color:transparent}
MenuWindow QFrame#frameRightSelectors QFrame#userBox{background:transparent;border:none;border-left:1px solid {{border}};border-radius:0px;border-top-right-radius:9px;border-bottom-right-radius:9px}
MenuWindow QFrame#frameRightSelectors QFrame#userBox:hover{background:{{surface.alt}}}
MenuWindow QFrame#frameRightSelectors QFrame#userBox:focus{background:{{primary.softer}}}
MenuWindow QFrame#frameRightSelectors QFrame#userBox[nexTone="open"]{background:{{surface.alt}}}
QDialog#PurchaseTransportDialog QLineEdit,QDialog#PurchaseTransportDialog QComboBox{min-height:19px;padding-top:3px;padding-bottom:3px}
QDialog#PurchaseReturnEntry QFrame#frameQuick QToolButton#btnQuickOutcomes{color:{{text}};font-size:14px;font-weight:bold}
QDialog#PurchaseReturnEntry QLineEdit#txtBill:read-only{background:{{surface}};color:{{text}}}
QDialog#PurchaseReturnEntry QLineEdit#txtBill:read-only:focus{border:1px solid {{primary}}}
QDialog#PurchaseReturnEntry QLineEdit#txtBill:read-only:disabled{background:{{surface.alt}};color:{{text.muted}}}
QDialog#PurchaseReturnBillPicker QLabel[nexRole="dlgMuted"]{color:{{text.muted}};font-size:11px}
QDialog#PurchaseReturnBillPicker QLabel[cap="true"]{color:{{text.muted}}}
QDialog#PurchaseReturnBillPicker QLineEdit#txtSearch{min-height:26px}
QDialog#PurchaseReturnBillPicker QLineEdit#txtSearch:focus{border:1px solid {{primary}}}
QDialog#PurchaseReturnBillPicker QCheckBox{color:{{text}};spacing:6px}
QDialog#PurchaseReturnOutcomesDialog QLabel#lblOutcomesTitle{color:{{text}};font-size:18px;font-weight:bold}
QDialog#PurchaseReturnOutcomesDialog QFrame#outcomeLegend{border:1px solid {{border}};background:{{border}}}
QDialog#PurchaseReturnOutcomesDialog QFrame#outcomeLegend QLabel{padding:5px 8px;background:{{surface}};color:{{text}}}
QDialog#PurchaseReturnOutcomesDialog QFrame#outcomeLegend QLabel[nexRole="legendHead"]{background:{{surface.alt}};font-weight:bold}
QDialog#PurchaseReturnOutcomesDialog QFrame#outcomeLegend QLabel[nexRole="legendName"]{font-weight:bold}
QDialog#GrnEntry QLabel#lblStatus[nexTone="amending"]{color:{{danger}};background:{{warning.bg}}}
CostBulkGrid{qproperty-toneDanger:{{danger}};qproperty-toneAmber:{{warning}};qproperty-toneMuted:{{text.muted}};qproperty-toneUp:{{rate.above}};qproperty-toneDown:{{rate.below}};qproperty-toneProfitPct:#6D28D9;qproperty-toneProfitRs:{{info}};qproperty-boxInputBg:{{success.bg}};qproperty-boxInputBorder:{{success}};qproperty-boxMrpBg:{{info.bg}};qproperty-boxMrpBorder:{{info}};qproperty-boxFollowBg:#F5F3FF;qproperty-boxFollowBorder:#8B5CF6;qproperty-boxDangerBg:{{danger.bg}};qproperty-boxDangerBorder:{{danger}};qproperty-boxAmberBg:{{warning.bg}};qproperty-boxAmberBorder:{{warning}};qproperty-boxTypeBorder:{{warning}};qproperty-boxTypedBorder:{{primary}};qproperty-chipTypeFg:{{on.primary}};qproperty-chipTypeBg:{{warning}};qproperty-chipTypedFg:{{on.primary}};qproperty-chipTypedBg:{{primary}};qproperty-chipTagFg:{{on.primary}};qproperty-chipTagBg:{{success}};qproperty-chipFollowFg:#6D28D9;qproperty-chipAllBrFg:{{danger}};qproperty-chipAllBrBg:{{danger.bg}};qproperty-chipScheduledFg:{{warning}};qproperty-chipScheduledBg:{{warning.bg}};qproperty-chipAllCoFg:{{info}};qproperty-chipAllCoBg:{{info.bg}};qproperty-rulePctFg:#6D28D9;qproperty-rulePctBg:#F1EAFD;qproperty-ruleRsFg:{{info}};qproperty-ruleRsBg:{{info.bg}};qproperty-ruleUserFg:{{text.muted}};qproperty-ruleUserBg:{{surface.alt}};qproperty-bandRuleFg:{{danger}};qproperty-bandRuleBg:{{danger.bg}};qproperty-strongWeight:600;qproperty-chipFontPx:10}
QDialog#CostBulkEntry NexTable#tblRows{qproperty-rowHeight:26}
QDialog#CostBulkEntry QLabel#lblRuleNote{font-size:12px}
QDialog#CostBulkFilterDialog QLabel[nexRole="sectionCap"],QDialog#CostBulkSetRuleDialog QLabel[nexRole="sectionCap"],QDialog#CostBulkChangeCostDialog QLabel[nexRole="sectionCap"]{color:{{primary}};font-weight:bold;font-size:12px;letter-spacing:0.5px;padding-top:4px}
QDialog#CostBulkFilterDialog QLabel#lblFilterFixed{background:{{danger.bg}};color:{{danger}};font-weight:600;padding:6px 12px;border-radius:4px}
QDialog#CostBulkSetRuleDialog QLabel#lblRuleNote{background:#F5F3FF;color:#6D28D9;padding:10px 12px;border-radius:6px}
QDialog#CostBulkSetRuleDialog QPushButton:checkable{padding:6px 18px}
QDialog#CostBulkSetRuleDialog QPushButton:checked,QDialog#CostBulkChangeCostDialog QPushButton#btnChangePct:checked,QDialog#CostBulkChangeCostDialog QPushButton#btnChangeRs:checked{background:{{primary}};color:{{on.primary}};border-color:{{primary}}}
QDialog#CostBulkChangeCostDialog QLineEdit#txtChangeBy{font-size:14px;padding:4px 8px}
QDialog#ItemQtyPriceEntry QFrame#ruleCard{color:{{border}}}
QDialog#ItemQtyPriceEntry QLabel#lblChangedChip{background:{{warning.bg}};color:{{warning}};font-weight:bold;font-size:11px;padding:3px 12px;border-radius:10px}
QDialog#ItemQtyPriceEntry QLabel#lblRedChip{background:{{danger.bg}};color:{{danger}};font-weight:bold;font-size:11px;padding:3px 12px;border-radius:10px}
QDialog#ItemQtyPriceEntry QtyCardGrid#tblCard{qproperty-rowHeight:26;qproperty-sideFontPx:10}
QDialog#ItemQtyPriceEntry CostBulkGrid#tblQtyPrices{qproperty-rowHeight:28}
QDialog#ItemQtyPriceEntry QLabel#lblCardNote{color:{{text}};padding:2px 0px}
QDialog#ItemQtyPriceEntry QFrame#frameButtons{background:{{surface.alt}};border-top:1px solid {{border}}}
QToolButton[nexRole="masterActionButton"][nexKeyHint="on"]{padding:5px 12px 16px 12px}
QToolButton[nexRole="masterActionButton"][nexKeyHint="none"]{padding:10px 12px 11px 12px}
QToolButton[nexRole="masterActionButton"] QLabel#crudKeyHint{color:{{text.muted}};background:transparent;border:none;font-size:9px;font-weight:600;padding:0px;margin:0px;min-height:12px;max-height:12px}
QToolButton[nexRole="masterActionButton"] QLabel#crudKeyHint:disabled{color:#C4C8CE}
QToolButton[nexRole="masterActionButton"][nexKeyHint="on"]:disabled,QToolButton[nexRole="masterActionButton"][nexKeyHint="none"]:disabled{background-color:#F5F5F5;color:#9CA3AF;border:1px solid {{border}}}
QDialog#ItemEntry QLabel#lblUnitSummary{color:{{text.muted}};background:{{surface.alt}};border:1px solid {{border}};border-radius:4px;padding:5px 10px}
QDialog#ItemQtyPriceEntry QLabel#lblFormTitle{font:25px;font-weight:bold;padding:5px 5px 5px 0px;qproperty-indent:0}
QDialog#ItemQtyPriceEntry QLabel#lblItemHeading,QDialog#ItemQtyPriceEntry QLabel#lblCardHeading,QDialog#ItemQtyPriceEntry QLabel#lblSlabsHeading,QDialog#ItemQtyPriceEntry QLabel#lblInwardHeading{color:{{info}};font-weight:bold;letter-spacing:0.3px}
QDialog#ItemQtyPriceEntry QFrame#ruleInward{color:{{border}}}
QDialog#ItemQtyPriceEntry QLabel#lblInwardNote{color:{{text.muted}};font-size:11px;background:transparent}
QDialog#dlgCostBulkSaveWarnings QLabel#lblSaveWarnNoRight{background:{{danger.bg}};color:{{danger}};padding:6px 10px;border-radius:4px}
QDialog#dlgCostBulkSaveWarnings QPushButton#btnSaveWarnBack,QDialog#dlgCostBulkSaveWarnings QPushButton#btnSaveWarnSave{padding:6px 24px}
QDialog#dlgCostBulkSaveWarnings QPushButton#btnSaveWarnBack:focus{border:2px solid {{primary}}}
QDialog#SaleOrderDeskEntry,QWidget QDialog#SaleOrderDeskEntry{background-color:{{surface}}}
QDialog#SaleOrderDeskEntry QLabel#lblFormTitle{font-size:20px;font-weight:bold;color:{{text}};padding:0px}
QDialog#SaleOrderDeskEntry QLabel#lblSubtitle{color:{{text.muted}};font-size:12px;padding:0px}
QDialog#SaleOrderDeskEntry QLabel#lblPill{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:{{primary}};background:{{primary.soft}}}
QDialog#SaleOrderDeskEntry QLabel#lblBeatsHead{color:{{primary}};font-weight:bold;font-size:12px}
QDialog#SaleOrderDeskEntry QLabel#lblBeatsSub{color:{{text.muted}};font-family:monospace;font-size:10px}
QDialog#SaleOrderDeskEntry SaleOrderDeskBeats#treeBeats{background:{{surface}};border:1px solid {{border}};qproperty-cityRowBg:{{surface.alt}};qproperty-cityWeight:700}
QDialog#SaleOrderDeskEntry SaleOrderDeskBeats#treeBeats::item{height:26px}
QDialog#SaleOrderDeskEntry SaleOrderDeskBeats#treeBeats::item:selected{background:{{table.selected}};color:{{table.selected.fg}}}
QDialog#SaleOrderDeskEntry SaleOrderDeskBeats#treeBeats QHeaderView::section{background:{{table.header.bg}};color:{{text}};font-weight:bold;border:none;border-bottom:1px solid {{border}};padding:4px 8px}
QDialog#SaleOrderDeskEntry QFrame#frameBeatTotal{background:{{surface.alt}};border:1px solid {{border}};border-radius:4px}
QDialog#SaleOrderDeskEntry QFrame#frameBeatTotal QLabel#lblBeatTotalCap{color:{{text.muted}};font-weight:bold;font-size:11px}
QDialog#SaleOrderDeskEntry QFrame#frameBeatTotal QLabel#lblBeatTotalOrders,QDialog#SaleOrderDeskEntry QFrame#frameBeatTotal QLabel#lblBeatTotalTon{color:{{text}};font-weight:bold}
QDialog#SaleOrderDeskEntry QLabel#lblBeatsHint{color:{{text.muted}};font-size:11px}
QDialog#SaleOrderDeskEntry QFrame#frameFilters,QDialog#SaleOrderDeskEntry QFrame#frameCustomer,QDialog#SaleOrderDeskEntry QFrame#frameTotals{background:{{surface.alt}};border:1px solid {{border}};border-radius:6px}
QDialog#SaleOrderDeskEntry QFrame#frameFilters QLabel,QDialog#SaleOrderDeskEntry QFrame#frameCustomer QLabel,QDialog#SaleOrderDeskEntry QFrame#frameTotals QLabel{background:transparent}
QDialog#SaleOrderDeskEntry QLabel[nexRole="deskCaption"]{color:{{text.muted}};font-size:11px}
QDialog#SaleOrderDeskEntry QLabel[nexRole="deskValue"]{color:{{text}};font-weight:bold}
QDialog#SaleOrderDeskEntry QLabel[nexRole="deskValue"][nexTone="danger"]{color:{{danger}}}
QDialog#SaleOrderDeskEntry QLabel[nexRole="deskValue"][nexTone="warning"]{color:{{warning}}}
QDialog#SaleOrderDeskEntry QLabel[nexRole="deskValue"][nexTone="dangerChip"]{color:{{on.primary}};background:{{danger}};border-radius:9px;padding:1px 10px;font-size:10px}
QDialog#SaleOrderDeskEntry QFrame#frameFilters SoDeskItemCombo#txtItem,QDialog#SaleOrderDeskEntry QFrame#frameFilters QLineEdit#txtSearch{min-width:190px}
QDialog#SaleOrderDeskEntry SaleOrderDeskGrid#tblOrders{qproperty-rowHeight:26;qproperty-chipFreshFg:#0F766E;qproperty-chipFreshBg:#DCF3F0;qproperty-chipPartFg:{{warning}};qproperty-chipPartBg:{{warning.bg}};qproperty-chipHoldFg:#6D28D9;qproperty-chipHoldBg:#EDE9FE;qproperty-chipCreditFg:{{on.primary}};qproperty-chipCreditBg:{{danger}};qproperty-chipBillFg:{{on.primary}};qproperty-chipBillBg:#B45309;qproperty-starColor:#B45309;qproperty-holdBarColor:#6D28D9;qproperty-pencilColor:{{info}};qproperty-packedColor:{{success}};qproperty-pendingColor:#B45309;qproperty-daysOverColor:{{danger}};qproperty-heldTextColor:{{text.muted}};qproperty-tickedRowBg:#FFFBEB;qproperty-chipFontPx:10;qproperty-strongWeight:600}
QDialog#SaleOrderDeskEntry SaleOrderDeskGrid#tblOrders::indicator,QDialog#SaleOrderDeskEntry SaleOrderDeskBeats#treeBeats::indicator{width:13px;height:13px;border:1px solid #CBD5E1;border-radius:2px;background:{{surface}}}
QDialog#SaleOrderDeskEntry SaleOrderDeskGrid#tblOrders::indicator:checked,QDialog#SaleOrderDeskEntry SaleOrderDeskBeats#treeBeats::indicator:checked{background:{{primary}};border-color:{{primary}};image:url(:/resources/assets/icons/check_white.svg)}
QDialog#SaleOrderDeskEntry SaleOrderDeskBeats#treeBeats::indicator:indeterminate{background:{{primary.soft}};border-color:{{primary}}}
QDialog#SaleOrderDeskEntry QLabel#lblHint{color:{{text.muted}};font-size:11px}
QDialog#SaleOrderDeskEntry QLabel#lblHint[nexTone="notice"]{color:{{info}}}
QDialog#SaleOrderDeskEntry QLabel[nexRole="deskTicked"]{color:{{primary}};font-weight:bold}
QDialog#SaleOrderDeskEntry QLabel[nexRole="deskStock"]{color:{{success}};font-weight:bold}
QDialog#SaleOrderDeskEntry QLabel[nexRole="deskStock"][nexTone="warning"]{color:{{warning}}}
QDialog#SaleOrderDeskEntry QLabel[nexRole="deskStock"][nexTone="muted"]{color:{{text.muted}};font-weight:normal}
QDialog#SaleOrderDeskEntry QFrame#lineTotals1,QDialog#SaleOrderDeskEntry QFrame#lineTotals2{color:{{border}}}
QDialog[nexRole="soDeskPopup"]{background-color:{{surface}}}
QDialog[nexRole="soDeskPopup"] QFrame#framePopupTitle{background:{{surface.alt}};border-bottom:1px solid {{border}}}
QDialog[nexRole="soDeskPopup"] QLabel#lblPopupTitle{color:{{text}};font-weight:bold;font-size:13px}
QDialog[nexRole="soDeskPopup"] QLabel[nexRole="muted"]{color:{{text.muted}};font-size:12px}
QDialog[nexRole="soDeskPopup"] QLabel[nexRole="note"]{color:{{text}};font-size:12px}
QDialog[nexRole="soDeskPopup"] QLabel[nexRole="hint"]{color:{{text.muted}};font-size:11px}
QDialog[nexRole="soDeskPopup"] QLabel[nexRole="caption"]{color:{{text.muted}}}
QDialog[nexRole="soDeskPopup"] QLabel[nexRole="requiredCaption"]{color:{{text.muted}}}
QDialog[nexRole="soDeskPopup"] QLabel[nexRole="strong"]{color:{{text}};font-weight:bold}
QDialog[nexRole="soDeskPopup"] QLabel[nexRole="total"]{color:{{primary}};font-weight:bold}
QDialog[nexRole="soDeskPopup"] QLabel[nexRole="refusals"]{color:{{danger}};font-size:12px}
QDialog[nexRole="soDeskPopup"] QLabel[nexTone="warning"]{color:#B45309}
QDialog[nexRole="soDeskPopup"] QLabel#lblPopupError{color:{{danger}}}
QDialog[nexRole="soDeskPopup"] QFrame#popupRule{color:{{border}};max-height:1px}
QDialog[nexRole="soDeskPopup"] QLineEdit#txtReason{border:1px solid {{primary}};border-radius:3px;padding:3px 6px}
QDialog[nexRole="soDeskPopup"] QLabel[nexRole="chip"]{font-size:10px;font-weight:bold;padding:2px 10px;border-radius:9px;color:{{text.muted}};background:{{surface.alt}}}
QDialog[nexRole="soDeskPopup"] QLabel[nexRole="chip"][nexTone="deliverable"]{color:{{success}};background:{{success.bg}}}
QDialog[nexRole="soDeskPopup"] QLabel[nexRole="chip"][nexTone="hold"]{color:#6D28D9;background:#EDE9FE}
QDialog[nexRole="soDeskPopup"] QLabel[nexRole="chip"][nexTone="urgent"]{color:#B45309;background:{{warning.bg}}}
QDialog[nexRole="soDeskPopup"] QLabel[nexRole="chip"][nexTone="normal"]{color:{{text.muted}};background:{{surface.alt}}}
QDialog[nexRole="soDeskPopup"] QLabel[nexRole="chip"][nexTone="credit"]{color:{{on.primary}};background:{{danger}}}
QDialog[nexRole="soDeskPopup"] QLabel[nexRole="chip"][nexTone="bill"]{color:{{on.primary}};background:#B45309}
QDialog[nexRole="soDeskPopup"] QPushButton[nexRole="danger"]{background:{{surface}};color:{{danger}};border:1px solid {{danger}};border-radius:4px;padding:6px 18px}
QDialog[nexRole="soDeskPopup"] QPushButton[nexRole="danger"]:disabled{color:{{text.muted}};border-color:{{border}}}
QDialog[nexRole="soDeskPopup"] QPushButton[nexRole="secondary"]:focus{border:2px solid {{primary}}}
QDialog#SoDeskNotOrderedDialog NexApiTableView#tblNotOrdered{border:1px solid {{border}}}
QDialog#TxnHistoryDialog QTabWidget#tabsHistory::pane{border:none;border-top:1px solid {{border}};top:-1px;background:transparent}
QDialog#TxnHistoryDialog QTabWidget#tabsHistory QTabBar::tab{padding:6px 4px;margin-right:22px;border:none;border-bottom:2px solid transparent;background:transparent;color:{{text.muted}};font-weight:bold}
QDialog#TxnHistoryDialog QTabWidget#tabsHistory QTabBar::tab:selected{color:{{primary}};border-bottom:2px solid {{primary}}}
QDialog#TxnHistoryDialog QTabWidget#tabsHistory QTabBar::tab:!selected:hover{color:{{text}};background:transparent}
QDialog#ItemLedgerEntry,QWidget QDialog#ItemLedgerEntry{background-color:{{surface}}}
QDialog#ItemLedgerEntry QLabel#ilTitle{color:{{text}};font-size:19px;font-weight:800}
QDialog#ItemLedgerEntry QLabel#ilContext{color:{{text.muted}};font-size:11px}
QDialog#ItemLedgerEntry QLabel#ilYear{background:{{info.bg}};color:{{info}};font-size:11px;font-weight:600;border-radius:9px;padding:2px 10px}
QDialog#ItemLedgerEntry QFrame#ilTabStrip{background:transparent;border:none;border-bottom:1px solid {{border}}}
QDialog#ItemLedgerEntry QTabBar#ilTabs{background:transparent}
QDialog#ItemLedgerEntry QTabBar#ilTabs::tab{background:transparent;color:{{text.muted}};border:none;border-bottom:2px solid transparent;padding:5px 12px 6px 12px;margin-right:6px;font-size:13px;font-weight:600}
QDialog#ItemLedgerEntry QTabBar#ilTabs::tab:hover{color:{{text}};background:transparent}
QDialog#ItemLedgerEntry QTabBar#ilTabs::tab:selected{color:{{primary}};border-bottom:2px solid {{primary}};background:transparent}
QDialog#ItemLedgerEntry QTabBar#ilTabs::tab:disabled{color:{{border}}}
QDialog#ItemLedgerEntry QLabel#ilTabKey{color:{{text.muted}};font-size:10px;font-weight:normal;background:transparent}
QDialog#ItemLedgerEntry QTabWidget#ilBody::pane{border:none;background:transparent;top:0px}
QDialog#ItemLedgerEntry QFrame#ilStrip{background:{{surface.alt}};border:1px solid {{border}};border-radius:6px}
QDialog#ItemLedgerEntry QFrame#ilStrip QLabel{background:transparent}
QDialog#ItemLedgerEntry QLabel[nexRole="ilFieldLabel"]{color:{{text.muted}};font-size:12px}
QDialog#ItemLedgerEntry QLabel[nexRole="ilRequired"]{color:{{danger}};font-size:12px;font-weight:bold}
QDialog#ItemLedgerEntry QLabel#ilFieldKey{color:{{text.muted}};font-size:10px;background:transparent}
QDialog#ItemLedgerEntry QLabel#ilFiltersCap{color:{{text.muted}};font-size:10px;font-weight:bold}
QDialog#ItemLedgerEntry QLabel[nexRole="ilFilterCap"]{color:{{text.muted}};font-size:11px}
QDialog#ItemLedgerEntry QLabel[nexRole="ilFilterVal"]{color:{{text}};font-size:11px;font-weight:600}
QDialog#ItemLedgerEntry QLabel[nexRole="ilStripHint"]{color:{{text.muted}};font-size:11px}
QDialog#ItemLedgerEntry QFrame#ilFacts{background:transparent;border:none}
QDialog#ItemLedgerEntry QLabel[nexRole="ilFact"]{background:{{surface.alt}};color:{{text}};font-size:11px;font-weight:600;border-radius:10px;padding:2px 10px}
QDialog#ItemLedgerEntry QLabel[nexRole="ilFact"][nexTone="teal"]{background:{{success.bg}};color:{{success}}}
QDialog#ItemLedgerEntry QLabel[nexRole="ilFact"][nexTone="amber"]{background:{{warning.bg}};color:{{warning}}}
QDialog#ItemLedgerEntry QLabel[nexRole="ilStepHint"]{color:{{text.muted}};font-size:11px}
QDialog#ItemLedgerEntry QFrame[nexRole="ilTile"]{background:{{surface}};border:1px solid {{border}};border-left:4px solid {{text}};border-radius:4px}
QDialog#ItemLedgerEntry QFrame[nexRole="ilTile"][nexTone="credit"]{border-left-color:{{success}}}
QDialog#ItemLedgerEntry QFrame[nexRole="ilTile"][nexTone="accent"]{border-left-color:{{primary}}}
QDialog#ItemLedgerEntry QFrame[nexRole="ilTile"][nexTone="muted"]{border-left-color:{{text.muted}}}
QDialog#ItemLedgerEntry QFrame[nexRole="ilTile"] QLabel{background:transparent;border:none}
QDialog#ItemLedgerEntry QFrame[nexRole="ilTile"] QLabel#tileHeading{color:{{text.muted}};font-size:10px;font-weight:600}
QDialog#ItemLedgerEntry QFrame[nexRole="ilTile"] QLabel#tileValue{color:{{text}};font-size:19px;font-weight:800}
QDialog#ItemLedgerEntry QFrame[nexRole="ilTile"] QLabel#tileValue[nexTone="credit"]{color:{{success}}}
QDialog#ItemLedgerEntry QFrame[nexRole="ilTile"] QLabel#tileValue[nexTone="accent"]{color:{{primary}}}
QDialog#ItemLedgerEntry QFrame[nexRole="ilTile"] QLabel#tileCaption{color:{{text.muted}};font-size:10px}
QDialog#ItemLedgerEntry QFrame[nexRole="ilSectionHead"]{background:transparent;border:none;border-bottom:1px solid {{border}}}
QDialog#ItemLedgerEntry QLabel[nexRole="ilSectionTitle"]{color:{{primary}};font-size:11px;font-weight:800;background:transparent}
QDialog#ItemLedgerEntry QLabel[nexRole="ilSectionNote"]{color:{{text.muted}};font-family:"DejaVu Sans Mono", "Consolas", monospace;font-size:10px;background:transparent}
QDialog#ItemLedgerEntry QLineEdit#ilFind{border:1px solid {{border}};border-radius:3px;padding:2px 6px;background:{{surface}};color:{{text}};font-size:12px}
QDialog#ItemLedgerEntry QSplitter#ilSplit::handle{background:transparent}
QDialog#ItemLedgerEntry QSplitter#ilSplit::handle:vertical{background:{{border}};margin:3px 0px}
QDialog#ItemLedgerEntry QSplitter#ilSplit::handle:vertical:hover{background:{{primary.soft.border}};margin:2px 0px}
QDialog#ItemLedgerEntry QFrame[nexRole="ilGridCard"]{background:{{surface}};border:1px solid {{border}};border-radius:3px}
QDialog#ItemLedgerEntry QLabel[nexRole="ilEmpty"]{color:{{text.muted}};font-size:13px;background:transparent}
QDialog#ItemLedgerEntry QFrame#ilSelected{background:{{surface.alt}};border:1px solid {{border}};border-radius:6px}
QDialog#ItemLedgerEntry QFrame#ilSelected[nexTone="pair"]{background:{{primary.softer}};border-color:{{primary.soft.border}}}
QDialog#ItemLedgerEntry QFrame#ilSelected QLabel{background:transparent}
QDialog#ItemLedgerEntry QLabel#ilSelHead{color:{{text}};font-size:12px;font-weight:bold}
QDialog#ItemLedgerEntry QLabel#ilSelBody{color:{{text.muted}};font-size:11px}
QDialog#ItemLedgerEntry QLabel[nexRole="ilTie"]{color:{{text.muted}};font-size:11px}
QDialog#ItemLedgerEntry QLabel[nexRole="ilTie"][nexTone="credit"]{color:{{success}}}
QDialog#ItemLedgerEntry QLabel[nexRole="ilTie"][nexTone="danger"]{color:{{danger}};font-weight:bold}
QDialog#ItemLedgerEntry QLabel[nexRole="ilNote"]{color:{{text.muted}};font-size:10px}
QDialog#ItemLedgerEntry QFrame#ilFooter{background:transparent;border:none;border-top:1px solid {{border}}}
ItemLedgerGrid{background-color:{{surface}};border:none;color:{{text}};font-size:12px;qproperty-unit:16;qproperty-rowHeight:27;qproperty-cellPadding:7;qproperty-strongWeight:700;qproperty-pillFontPx:9;qproperty-toneAccent:{{primary}};qproperty-toneCredit:{{success}};qproperty-toneDanger:{{danger}};qproperty-toneAmber:{{warning}};qproperty-toneOrange:{{warning}};qproperty-toneInfo:{{info}};qproperty-toneTeal:{{success}};qproperty-toneMuted:{{text.muted}};qproperty-rowLine:{{border}};qproperty-focusRowBg:{{primary.softer}};qproperty-focusRowBorder:{{primary}};qproperty-focusRowBar:{{primary}};qproperty-shadeRowBg:{{surface.alt}};qproperty-chipGreyBg:{{surface.alt}};qproperty-chipGreyFg:{{text.muted}};qproperty-chipSaleBg:{{info.bg}};qproperty-chipSaleFg:{{info}};qproperty-chipPurchaseBg:{{success.bg}};qproperty-chipPurchaseFg:{{success}};qproperty-chipInternalBg:{{success.bg}};qproperty-chipInternalFg:{{success}};qproperty-chipBranchBg:{{primary.soft}};qproperty-chipBranchFg:{{primary}};qproperty-chipBucketBg:{{warning.bg}};qproperty-chipBucketFg:{{warning}};qproperty-chipAmendedBg:{{warning.bg}};qproperty-chipAmendedFg:{{warning}};qproperty-chipValueBg:{{info.bg}};qproperty-chipValueFg:{{info}}}
ItemLedgerGrid::item{border:none;padding:0px;background:transparent}
ItemLedgerGrid QHeaderView{background-color:{{table.header.bg}}}
ItemLedgerGrid QHeaderView::section:horizontal{background-color:{{table.header.bg}};color:{{text}};font-size:11px;font-weight:bold;padding:6px 7px;border:none;border-bottom:1px solid {{border}}}
ItemLedgerGrid QHeaderView::section:horizontal:hover{background-color:{{surface.alt}}}
ItemLedgerGrid[nexRole="ilTotals"]{background-color:{{surface.alt}};font-weight:bold;border:none;qproperty-rowLine:{{surface.alt}};qproperty-topLine:{{border}}}
ItemLedgerGrid[nexRole="ilClosing"]{background-color:{{primary.softer}};font-weight:bold;border:none;qproperty-rowLine:{{primary.softer}};qproperty-topLine:{{border}}}
QDialog#ItemLedgerMore{background-color:{{surface}};font-size:13px}
QDialog#ItemLedgerMore QFrame#moreHeadRow{background:transparent;border:none;border-bottom:1px solid {{border}}}
QDialog#ItemLedgerMore QLabel#moreHead{color:{{primary}};font-size:13px;font-weight:800}
QDialog#ItemLedgerMore QLabel#moreWhat{color:{{text.muted}};font-size:11px}
QDialog#ItemLedgerMore QLabel[nexRole="moreCap"]{color:{{text}};font-size:12px}
QDialog#ItemLedgerMore QLabel[nexRole="moreNote"]{color:{{text.muted}};font-size:11px}
QDialog#ItemLedgerMore QFrame#moreFoot{background:transparent;border:none;border-top:1px solid {{border}}}
VehicleEntry QLabel#headerIcon,TransporterEntry QLabel#headerIcon{background:{{primary.soft}};color:{{primary}};border:1px solid {{primary.soft.border}};border-radius:8px;font-size:16px;font-weight:700}
VehicleEntry QLineEdit:disabled,VehicleEntry QComboBox:disabled,TransporterEntry QLineEdit:disabled,TransporterEntry QComboBox:disabled{background-color:{{surface.alt}};color:{{text.muted}};border:1px solid {{border}}}
VehicleEntry QLabel[class="fieldLabel"]:disabled,TransporterEntry QLabel[class="fieldLabel"]:disabled{color:{{text}}}
QDialog#SaleReturnEntry,QWidget QDialog#SaleReturnEntry{background-color:{{surface}}}
QDialog#SaleReturnEntry{qproperty-strongWeight:700}
QDialog#SaleReturnEntry QLabel#lblFormTitle{font-size:20px;font-weight:bold;color:{{text}}}
QDialog#SaleReturnEntry QLabel#lblSubtitle{color:{{text.muted}};font-size:12px}
QDialog#SaleReturnEntry QLabel#lblStatus{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:{{warning}};background:{{warning.bg}}}
QDialog#SaleReturnEntry QLabel#lblStatus[nexTone="draft"]{color:{{warning}};background:{{warning.bg}}}
QDialog#SaleReturnEntry QLabel#lblStatus[nexTone="posted"]{color:{{success}};background:{{success.bg}}}
QDialog#SaleReturnEntry QLabel#lblStatus[nexTone="cancelled"]{color:{{danger}};background:{{danger.bg}}}
QDialog#SaleReturnEntry QLabel#lblStatus[nexTone="awaiting"]{color:#6D28D9;background:#EDE9FE}
QDialog#SaleReturnEntry QLabel#lblStatus[nexTone="rejected"]{color:{{danger}};background:{{danger.bg}};border:1px solid {{danger}};padding:2px 11px}
QDialog#SaleReturnEntry QLabel#lblStatus[nexTone="review-rejected"]{color:{{warning}};background:{{warning.bg}};border:1px solid {{warning}};padding:2px 11px}
QDialog#SaleReturnEntry QLabel#lblStatus[nexTone="amending"]{color:{{info}};background:{{info.bg}}}
QDialog#SaleReturnEntry QFrame#frameQuick QToolButton{border:1px solid {{border}};border-radius:6px;padding:2px;background:{{surface}}}
QDialog#SaleReturnEntry QFrame#frameQuick QToolButton:hover{background:{{surface.alt}}}
QDialog#SaleReturnEntry QFrame#frameQuick QToolButton:disabled{background:{{surface.alt}};border:1px solid {{surface.alt}}}
QDialog#SaleReturnEntry QFrame#frameQuick QToolButton#btnQuickHelp{color:{{text}};font-size:14px;font-weight:bold}
QDialog#SaleReturnEntry QLabel#lblQuickLegend{color:{{text.muted}};font-family:monospace;font-size:10px}
QDialog#SaleReturnEntry QFrame#framePostedChips QLabel{font-size:11px;font-weight:bold;padding:3px 10px;border-radius:10px;color:{{text.muted}};background:{{surface.alt}}}
QDialog#SaleReturnEntry QFrame#framePostedChips QLabel#lblChipCredit{color:{{danger}};background:{{danger.bg}}}
QDialog#SaleReturnEntry QFrame#framePostedChips QLabel#lblChipSettle{color:{{info}};background:{{info.bg}}}
QDialog#SaleReturnEntry QFrame#framePostedChips QLabel#lblChipCharges,QDialog#SaleReturnEntry QFrame#framePostedChips QLabel#lblChipStock{color:{{text}};background:{{surface.alt}}}
QDialog#SaleReturnEntry QFrame#framePostedChips QLabel#lblChipLoyalty{color:#6D28D9;background:#EDE9FE}
QDialog#SaleReturnEntry QFrame#framePostedChips QLabel#lblChipIrn{color:{{text.muted}};background:{{surface.alt}};font-weight:normal}
QDialog#SaleReturnEntry QFrame#frameRejected{background:{{danger.bg}};border:1px solid {{danger}};border-radius:6px}
QDialog#SaleReturnEntry QFrame#frameRejected QLabel#lblRejectedChip{font-size:10px;font-weight:bold;padding:2px 8px;border-radius:8px;color:{{on.primary}};background:{{danger}}}
QDialog#SaleReturnEntry QFrame#frameRejected QLabel#lblRejectedNote{color:{{text}};background:transparent}
QDialog#SaleReturnEntry QLabel#lblHeaderSection,QDialog#SaleReturnEntry QLabel#lblRowsSection,QDialog#SaleReturnEntry QLabel#lblChargesSection{color:{{primary}};font-weight:bold;font-size:12px}
QDialog#SaleReturnEntry QLabel#lblHeaderHint,QDialog#SaleReturnEntry QLabel#lblRowsHint,QDialog#SaleReturnEntry QLabel#lblChargesHint,QDialog#SaleReturnEntry QLabel#lblChargeTicksHint,QDialog#SaleReturnEntry QLabel#lblGridHint,QDialog#SaleReturnEntry QLabel#lblChargesFoot{color:{{text.muted}};font-family:monospace;font-size:10px}
QDialog#SaleReturnEntry QLabel[cap="true"]{color:{{text.muted}}}
QDialog#SaleReturnEntry QLabel[cap="true"]:disabled{color:{{text.muted}}}
QDialog#SaleReturnEntry QLineEdit:read-only{background:{{surface.alt}};color:{{text.muted}}}
QDialog#SaleReturnEntry QLineEdit#ddBill:read-only{background:{{surface}};color:{{text}}}
QDialog#SaleReturnEntry QLineEdit#ddBill:focus{border:1px solid {{primary}}}
QDialog#SaleReturnEntry QLineEdit#ddBill:disabled{background:{{surface.alt}};color:{{text.muted}}}
QDialog#SaleReturnEntry QLineEdit#txtTransport:read-only{background:{{surface}};color:{{text}}}
QDialog#SaleReturnEntry QLineEdit:disabled,QDialog#SaleReturnEntry QComboBox:disabled{background-color:{{surface.alt}};color:{{text.muted}}}
QDialog#SaleReturnEntry NexDropdownMulti QFrame#nexTokenFrame{border:1px solid {{border}};border-radius:4px;background:{{surface}}}
QDialog#SaleReturnEntry NexDropdownMulti QFrame#nexTokenFrame:disabled{background:{{surface.alt}}}
QDialog#SaleReturnEntry QFrame#nexTokenFrame QLineEdit{background:transparent;border:none;min-width:24px;max-width:48px}
QDialog#SaleReturnEntry QFrame#nexChip{background:{{surface.alt}};border:1px solid {{border}};border-radius:10px}
QDialog#SaleReturnEntry QFrame#nexChip QLabel{color:{{text}}}
QDialog#SaleReturnEntry QFrame#nexChip QPushButton{color:{{text.muted}}}
QDialog#SaleReturnEntry QFrame#nexChip QPushButton:hover{color:{{primary}}}
QDialog#SaleReturnEntry QFrame#nexChip[nexRole="primaryChip"]{background:{{primary.soft}};border:1px solid {{primary}}}
QDialog#SaleReturnEntry QFrame#nexChip[nexRole="primaryChip"] QLabel{color:{{primary}}}
QDialog#SaleReturnEntry QCheckBox{color:{{text}};spacing:6px}
QDialog#SaleReturnEntry QCheckBox:disabled{color:{{text.muted}}}
QDialog#SaleReturnEntry QFrame#frameCreditNote{background:{{surface}};border:1px solid {{border}};border-radius:6px}
QDialog#SaleReturnEntry QFrame#frameCreditNote QLabel{background:transparent;color:{{text}}}
QDialog#SaleReturnEntry QFrame#frameCreditNote QLabel#lblCnCaption{color:{{text.muted}};font-size:11px;font-weight:bold}
QDialog#SaleReturnEntry QFrame#frameCreditNote QLabel#lblCnAmount{font-size:22px;font-weight:bold;color:{{text}}}
QDialog#SaleReturnEntry QFrame#frameCreditNote QLabel[cap="true"]{color:{{text.muted}};font-size:11px}
QDialog#SaleReturnEntry QFrame#frameCreditNote QLabel#lblCnFoot{color:{{text.muted}};font-size:10px}
QDialog#SaleReturnEntry QFrame#frameCreditNote QLabel#lblCnQty,QDialog#SaleReturnEntry QFrame#frameCreditNote QLabel#lblCnSettles{color:{{text}}}
QDialog#SaleReturnEntry QFrame#frameCreditNote QLabel#lblSettlesLink{color:{{info}}}
QDialog#SaleReturnEntry QFrame#frameServerFacts{background:#F5F3FF;border:1px solid #DDD6FE;border-radius:6px}
QDialog#SaleReturnEntry QFrame#frameServerFacts QFrame{background:transparent;border:none}
QDialog#SaleReturnEntry QFrame#frameServerFacts QLabel{background:transparent;color:{{text}}}
QDialog#SaleReturnEntry QFrame#frameServerFacts QLabel#lblFactsTitle{color:#6D28D9;font-weight:bold;font-size:11px}
QDialog#SaleReturnEntry QFrame#frameServerFacts QLabel#lblFactsSub{color:{{text.muted}};font-size:10px}
QDialog#SaleReturnEntry QFrame#frameServerFacts QLabel[cap="true"]{color:{{text.muted}};font-size:11px}
QDialog#SaleReturnEntry QFrame#frameServerFacts QLabel#lblFactLoyalty[nexTone="points"]{color:#6D28D9}
QDialog#SaleReturnEntry QFrame#frameServerFacts QLabel#lblFactPromo[nexTone="warning"]{color:{{warning}}}
QDialog#SaleReturnEntry QFrame#frameButtons{background:{{surface}};border-top:1px solid {{border}}}
QDialog#SaleReturnEntry QLabel#lblHint{color:{{text.muted}}}
QDialog#SaleReturnBillPicker,QDialog#SaleReturnLastSalesDialog,QDialog#SaleReturnAdjustDialog,QDialog#SaleReturnRefundDialog,QDialog#SaleReturnSettleHelp,QDialog#SaleReturnLinePickDialog{background:{{surface}}}
QDialog#SaleReturnBillPicker QLabel[nexRole="dlgTitle"],QDialog#SaleReturnLastSalesDialog QLabel[nexRole="dlgTitle"],QDialog#SaleReturnAdjustDialog QLabel[nexRole="dlgTitle"],QDialog#SaleReturnRefundDialog QLabel[nexRole="dlgTitle"],QDialog#SaleReturnSettleHelp QLabel[nexRole="dlgTitle"],QDialog#SaleReturnLinePickDialog QLabel[nexRole="dlgTitle"]{color:{{text}};font-size:18px;font-weight:bold}
QDialog#SaleReturnBillPicker QLabel[nexRole="dlgMuted"],QDialog#SaleReturnLastSalesDialog QLabel[nexRole="dlgMuted"],QDialog#SaleReturnAdjustDialog QLabel[nexRole="dlgMuted"],QDialog#SaleReturnRefundDialog QLabel[nexRole="dlgMuted"],QDialog#SaleReturnSettleHelp QLabel[nexRole="dlgMuted"],QDialog#SaleReturnLinePickDialog QLabel[nexRole="dlgMuted"]{color:{{text.muted}};font-size:11px}
QDialog#SaleReturnBillPicker QLabel[cap="true"]{color:{{text.muted}}}
QDialog#SaleReturnBillPicker QLineEdit#txtSearch{min-height:26px}
QDialog#SaleReturnBillPicker QLineEdit#txtSearch:focus{border:1px solid {{primary}}}
QDialog#SaleReturnBillPicker QCheckBox{color:{{text}};spacing:6px}
QDialog#SaleReturnAdjustDialog{qproperty-strongWeight:700}
QDialog#SaleReturnRefundDialog QFrame#frameShareHelp{background:{{surface}};border:1px solid {{border}};border-radius:6px}
QDialog#SaleReturnRefundDialog QFrame#frameShareHelp QLabel{background:transparent;color:{{text.muted}};font-size:11px}
QDialog#SaleReturnRefundDialog QFrame#frameShareHelp QLabel#lblShareHelpTitle{color:{{text}};font-size:16px;font-weight:bold}
QDialog#SaleReturnRefundDialog QLabel#lblNoMoneyTitle{color:#6D28D9;font-weight:bold;font-size:11px}
QDialog#SaleReturnAdjustDialog QFrame#frameAdjustTotals,QDialog#SaleReturnRefundDialog QFrame#frameRefundTotals{background:{{surface.alt}};border:1px solid {{border}};border-radius:6px}
QDialog#SaleReturnAdjustDialog QFrame#frameAdjustTotals QFrame,QDialog#SaleReturnRefundDialog QFrame#frameRefundTotals QFrame{background:transparent;border:none}
QDialog#SaleReturnAdjustDialog QFrame#frameAdjustTotals QLabel,QDialog#SaleReturnRefundDialog QFrame#frameRefundTotals QLabel{background:transparent;color:{{text}}}
QDialog#SaleReturnAdjustDialog QFrame#frameAdjustTotals QLabel[cap="true"],QDialog#SaleReturnRefundDialog QFrame#frameRefundTotals QLabel[cap="true"]{color:{{text.muted}};font-size:11px}
QDialog#SaleReturnAdjustDialog QLabel#lblAdjAdjusted{color:{{info}}}
QDialog#SaleReturnAdjustDialog QLabel#lblAdjLeft,QDialog#SaleReturnRefundDialog QLabel#lblRefLeft,QDialog#SaleReturnRefundDialog QLabel#lblRefPointsBack{color:#6D28D9}
QDialog#SaleReturnRefundDialog QLabel#lblRefRefunded{color:{{danger}}}
QDialog#SaleReturnAdjustDialog QLabel#lblAdjustFoot,QDialog#SaleReturnRefundDialog QLabel#lblRefundFoot,QDialog#SaleReturnRefundDialog QLabel#lblTenderHint,QDialog#SaleReturnBillPicker QLabel#lblPickerKeys,QDialog#SaleReturnLastSalesDialog QLabel#lblSalesFoot{color:{{text.muted}};font-size:11px}
QDialog#SaleBillEntry QPushButton#lblReturnChip{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;border:1px solid {{warning}};color:{{warning}};background:{{warning.bg}};text-align:center}
QDialog#SaleBillEntry QPushButton#lblReturnChip[nexTone="partial"]{color:{{warning}};background:{{warning.bg}};border:1px solid {{warning}}}
QDialog#SaleBillEntry QPushButton#lblReturnChip[nexTone="full"]{color:{{danger}};background:{{danger.bg}};border:1px solid {{danger}}}
QDialog#SaleBillEntry QPushButton#lblReturnChip:hover{background:{{surface.alt}}}
QDialog#StockSummaryEntry,QWidget QDialog#StockSummaryEntry{background-color:{{surface}}}
QDialog#StockSummaryEntry QLabel#ssTitle{color:{{text}};font-size:19px;font-weight:800}
QDialog#StockSummaryEntry QLabel#ssContext{color:{{text.muted}};font-size:11px}
QDialog#StockSummaryEntry QLabel#ssAsOf{background:{{surface.alt}};color:{{text.muted}};font-size:11px;border-radius:9px;padding:2px 10px}
QDialog#StockSummaryEntry QLabel#ssYear{background:{{info.bg}};color:{{info}};font-size:11px;font-weight:600;border-radius:9px;padding:2px 10px}
QDialog#StockSummaryEntry QFrame#ssTabStrip{background:transparent;border:none;border-bottom:1px solid {{border}}}
QDialog#StockSummaryEntry QTabBar#ssTabs{background:transparent}
QDialog#StockSummaryEntry QTabBar#ssTabs::tab{background:transparent;color:{{text.muted}};border:none;border-bottom:2px solid transparent;padding:5px 12px 6px 12px;margin-right:6px;font-size:13px;font-weight:600}
QDialog#StockSummaryEntry QTabBar#ssTabs::tab:hover{color:{{text}};background:transparent}
QDialog#StockSummaryEntry QTabBar#ssTabs::tab:selected{color:{{primary}};border-bottom:2px solid {{primary}};background:transparent}
QDialog#StockSummaryEntry QTabBar#ssTabs::tab:disabled{color:{{border}}}
QDialog#StockSummaryEntry QLabel#ssTabKey{color:{{text.muted}};font-size:10px;font-weight:normal;background:transparent}
QDialog#StockSummaryEntry QTabWidget#ssBody::pane{border:none;background:transparent;top:0px}
QDialog#StockSummaryEntry QFrame#ssStrip{background:{{surface.alt}};border:1px solid {{border}};border-radius:6px}
QDialog#StockSummaryEntry QFrame#ssStrip QLabel{background:transparent}
QDialog#StockSummaryEntry QLabel[nexRole="ssFieldLabel"]{color:{{text.muted}};font-size:12px}
QDialog#StockSummaryEntry QLabel[nexRole="ssRequired"]{color:{{danger}};font-size:12px;font-weight:bold}
QDialog#StockSummaryEntry QLabel#ssFiltersCap{color:{{text.muted}};font-size:10px;font-weight:bold}
QDialog#StockSummaryEntry QLabel[nexRole="ssFilterCap"]{color:{{text.muted}};font-size:11px}
QDialog#StockSummaryEntry QLabel[nexRole="ssFilterVal"]{color:{{text}};font-size:11px;font-weight:600}
QDialog#StockSummaryEntry QLabel[nexRole="ssStripHint"]{color:{{text.muted}};font-size:11px}
QDialog#StockSummaryEntry QLabel#ssStale{background:{{warning.bg}};color:{{warning}};border:1px solid {{warning}};border-radius:4px;padding:4px 10px;font-size:12px;font-weight:600}
QDialog#StockSummaryEntry QFrame[nexRole="ssTile"]{background:{{surface}};border:1px solid {{border}};border-left:4px solid {{text}};border-radius:4px}
QDialog#StockSummaryEntry QFrame[nexRole="ssTile"][nexTone="accent"]{border-left-color:{{primary}}}
QDialog#StockSummaryEntry QFrame[nexRole="ssTile"][nexTone="danger"]{border-left-color:{{danger}}}
QDialog#StockSummaryEntry QFrame[nexRole="ssTile"][nexTone="orange"]{border-left-color:{{warning}}}
QDialog#StockSummaryEntry QFrame[nexRole="ssTile"][nexTone="info"]{border-left-color:{{info}}}
QDialog#StockSummaryEntry QFrame[nexRole="ssTile"][nexTone="teal"]{border-left-color:{{success}}}
QDialog#StockSummaryEntry QFrame[nexRole="ssTile"]:hover{background:{{surface.alt}}}
QDialog#StockSummaryEntry QFrame[nexRole="ssTile"][ssOn="true"]{background:{{primary.softer}};border-color:{{primary.soft.border}}}
QDialog#StockSummaryEntry QFrame[nexRole="ssTile"] QLabel{background:transparent;border:none}
QDialog#StockSummaryEntry QFrame[nexRole="ssTile"] QLabel#tileHeading{color:{{text.muted}};font-size:10px;font-weight:600}
QDialog#StockSummaryEntry QFrame[nexRole="ssTile"] QLabel#tileValue{color:{{text}};font-size:19px;font-weight:800}
QDialog#StockSummaryEntry QFrame[nexRole="ssTile"] QLabel#tileValue[nexTone="accent"]{color:{{primary}}}
QDialog#StockSummaryEntry QFrame[nexRole="ssTile"] QLabel#tileValue[nexTone="danger"]{color:{{danger}}}
QDialog#StockSummaryEntry QFrame[nexRole="ssTile"] QLabel#tileCaption{color:{{text.muted}};font-size:10px}
QDialog#StockSummaryEntry QFrame[nexRole="ssTile"] QLabel#tileValue:disabled{color:{{text.muted}}}
QDialog#StockSummaryEntry QFrame[nexRole="ssSectionHead"]{background:transparent;border:none;border-bottom:1px solid {{border}}}
QDialog#StockSummaryEntry QLabel[nexRole="ssSectionTitle"]{color:{{primary}};font-size:11px;font-weight:800;background:transparent}
QDialog#StockSummaryEntry QLabel[nexRole="ssSectionNote"]{color:{{text.muted}};font-family:"DejaVu Sans Mono", "Consolas", monospace;font-size:10px;background:transparent}
QDialog#StockSummaryEntry QLabel#lblBranchesViewNote{color:{{text.muted}};font-size:11px;font-style:italic;background:transparent}
QDialog#StockSummaryEntry QLineEdit#ssFind{border:1px solid {{border}};border-radius:3px;padding:2px 6px;background:{{surface}};color:{{text}};font-size:12px}
QDialog#StockSummaryEntry QLabel#ssFieldKey{color:{{text.muted}};font-size:10px;background:transparent}
QDialog#StockSummaryEntry QPushButton#ssFilterChip{background:{{primary.softer}};color:{{primary}};border:1px solid {{primary.soft.border}};border-radius:10px;padding:2px 10px;font-size:11px;font-weight:600;min-height:0px}
QDialog#StockSummaryEntry QPushButton#ssFilterChip:hover{background:{{primary.soft}}}
QDialog#StockSummaryEntry QSplitter#ssSplit::handle{background:transparent}
QDialog#StockSummaryEntry QSplitter#ssSplit::handle:vertical{background:{{border}};margin:3px 0px}
QDialog#StockSummaryEntry QSplitter#ssSplit::handle:vertical:hover{background:{{primary.soft.border}};margin:2px 0px}
QDialog#StockSummaryEntry QFrame[nexRole="ssGridCard"]{background:{{surface}};border:1px solid {{border}};border-radius:3px}
QDialog#StockSummaryEntry QFrame[nexRole="ssMoveCard"]{background:transparent;border:none}
QDialog#StockSummaryEntry QLabel[nexRole="ssEmpty"]{color:{{text.muted}};font-size:13px;background:transparent}
QDialog#StockSummaryEntry QLabel[nexRole="ssTie"]{color:{{text.muted}};font-size:11px}
QDialog#StockSummaryEntry QLabel[nexRole="ssTie"][nexTone="credit"]{color:{{success}}}
QDialog#StockSummaryEntry QLabel[nexRole="ssTie"][nexTone="danger"]{color:{{danger}};font-weight:bold;text-decoration:underline}
QDialog#StockSummaryEntry QLabel[nexRole="ssNote"]{color:{{text.muted}};font-size:11px}
QDialog#StockSummaryEntry QFrame#ssFacts{background:{{surface.alt}};border:1px solid {{border}};border-radius:6px}
QDialog#StockSummaryEntry QFrame#ssFacts QLabel{background:transparent}
QDialog#StockSummaryEntry QLabel[nexRole="ssFactCap"]{color:{{text.muted}};font-size:10px;font-weight:600}
QDialog#StockSummaryEntry QLabel[nexRole="ssFactVal"]{color:{{text}};font-size:12px}
QDialog#StockSummaryEntry QFrame#ssFacts QLabel[nexRole="ssFactChip"]{background:{{warning.bg}};color:{{warning}};font-size:9px;font-weight:bold;border-radius:8px;padding:1px 8px}
QDialog#StockSummaryEntry QFrame#ssFooter{background:transparent;border:none;border-top:1px solid {{border}}}
StockSummaryGrid{qproperty-pillDangerBg:{{danger.bg}};qproperty-pillDangerFg:{{danger}};qproperty-pillAmberBg:{{warning.bg}};qproperty-pillAmberFg:{{warning}};qproperty-pillMutedBg:{{surface.alt}};qproperty-pillMutedFg:{{text.muted}};qproperty-negativeRowBg:{{primary.softer}};qproperty-infoRowBg:{{info.bg}};qproperty-nameWeight:600}
QDialog#StockSummaryEntry StockSummaryGrid:disabled{color:{{text.muted}}}
StockSummaryGrid#ssMove{background-color:transparent;qproperty-rowLine:transparent;qproperty-rowHeight:22}
StockSummaryGrid#ssMove QHeaderView{background-color:transparent}
StockSummaryGrid#ssMove QHeaderView::section:horizontal{background-color:transparent;color:{{text.muted}};font-weight:normal;border:none}
StockSummaryGrid[nexRole="ssMoveTotal"]{background-color:transparent;font-weight:bold;border:none;qproperty-rowHeight:26;qproperty-rowLine:transparent;qproperty-topLine:{{border}}}
QDialog#StockSummaryMore{background-color:{{surface}};font-size:13px}
QDialog#StockSummaryMore QFrame#moreHeadRow{background:transparent;border:none;border-bottom:1px solid {{border}}}
QDialog#StockSummaryMore QLabel#moreHead{color:{{primary}};font-size:13px;font-weight:800}
QDialog#StockSummaryMore QLabel#moreWhat{color:{{text.muted}};font-size:11px}
QDialog#StockSummaryMore QLabel[nexRole="moreCap"]{color:{{text}};font-size:12px}
QDialog#StockSummaryMore QLabel[nexRole="moreNote"]{color:{{text.muted}};font-size:11px}
QDialog#StockSummaryMore QFrame#moreFoot{background:transparent;border:none;border-top:1px solid {{border}}}
ItemLedgerGrid[nexRole="ilCostAdj"]{background-color:{{surface.alt}};border:none;qproperty-rowLine:{{surface.alt}};qproperty-topLine:transparent}
QDialog#VoucherTypeMaster,QWidget QDialog#VoucherTypeMaster{background-color:{{surface}}}
QDialog#VoucherTypeMaster QLabel#vtTitle{color:{{text}};font-size:20px;font-weight:700}
QDialog#VoucherTypeMaster QLabel#vtSubtitle{color:{{text.muted}}}
QDialog#VoucherTypeMaster QLabel#vtCompany{color:{{text.muted}}}
QDialog#VoucherTypeMaster QFrame#vtTreePanel{background:{{surface.alt}};border:1px solid {{border}};border-radius:4px}
QDialog#VoucherTypeMaster QFrame#vtTreePanel QLabel{background:transparent}
QDialog#VoucherTypeMaster QLineEdit#edtSearch{background:{{surface}};border:1px solid {{border}};border-radius:3px;padding:3px 8px;color:{{text}}}
QDialog#VoucherTypeMaster QLabel#vtFieldKey{color:{{text.muted}};background:transparent}
QDialog#VoucherTypeMaster QComboBox#cboKind{background:{{surface}};border:1px solid {{border}};border-radius:3px;padding:2px 8px;color:{{text}}}
QDialog#VoucherTypeMaster VoucherTypeTree#treeTypes{background:transparent;border:none;color:{{text}};selection-background-color:{{primary}};selection-color:{{on.primary}};outline:0;qproperty-groupFg:{{text.muted}};qproperty-ruleColor:{{border}};qproperty-abbrFg:{{text.muted}};qproperty-mutedFg:{{text.muted}};qproperty-childrenFg:{{info}};qproperty-childrenBg:{{info.bg}};qproperty-kindDocFg:{{info}};qproperty-kindDocBg:{{info.bg}};qproperty-kindRegFg:{{success}};qproperty-kindRegBg:{{success.bg}};qproperty-kindNumFg:{{text.muted}};qproperty-kindNumBg:{{border}};qproperty-strongWeight:600;qproperty-rowHeight:24}
QDialog#VoucherTypeMaster VoucherTypeTree#treeTypes::item{border:none;padding:0px}
QDialog#VoucherTypeMaster VoucherTypeTree#treeTypes::item:selected{background:{{primary}};color:{{on.primary}}}
QDialog#VoucherTypeMaster VoucherTypeTree#treeTypes::branch:selected{background:{{primary}}}
QDialog#VoucherTypeMaster QFrame#vtTreeRule{color:{{border}}}
QDialog#VoucherTypeMaster QLabel[nexRole="vtKind"]{font-weight:bold;border-radius:3px;min-width:18px;max-width:18px;min-height:18px;max-height:18px}
QDialog#VoucherTypeMaster QLabel[nexRole="vtKind"][nexTone="doc"]{color:{{info}};background:{{info.bg}}}
QDialog#VoucherTypeMaster QLabel[nexRole="vtKind"][nexTone="register"]{color:{{success}};background:{{success.bg}}}
QDialog#VoucherTypeMaster QLabel[nexRole="vtKind"][nexTone="numbering"]{color:{{text.muted}};background:{{border}}}
QDialog#VoucherTypeMaster QLabel[nexRole="vtLegend"]{color:{{text.muted}}}
QDialog#VoucherTypeMaster QLabel#lblTreeCount{color:{{text.muted}}}
QDialog#VoucherTypeMaster QFrame#vtFormPanel{background:{{surface}};border:1px solid {{border}};border-radius:4px}
QDialog#VoucherTypeMaster QFrame#vtFormHead,QDialog#VoucherTypeMaster QFrame#vtFormFoot,QDialog#VoucherTypeMaster QScrollArea#vtFormScroll,QDialog#VoucherTypeMaster QWidget#vtFormBody{background:transparent;border:none}
QDialog#VoucherTypeMaster QFrame#vtFormRule,QDialog#VoucherTypeMaster QFrame#vtFootRule{color:{{border}}}
QDialog#VoucherTypeMaster QLabel#vtIcon{background:{{primary.soft}};color:{{primary}};border-radius:8px;font-weight:800}
QDialog#VoucherTypeMaster QLabel#lblTypeName{color:{{text}};font-size:20px;font-weight:700}
QDialog#VoucherTypeMaster QLabel#lblTypeCode{color:{{text.muted}};background:{{surface.alt}};border-radius:4px;padding:1px 7px}
QDialog#VoucherTypeMaster QLabel#lblTypeLine{color:{{text.muted}}}
QDialog#VoucherTypeMaster QLabel[nexRole="pill"]{background:{{surface.alt}};color:{{text.muted}};font-weight:600;padding:3px 10px;border-radius:11px}
QDialog#VoucherTypeMaster QLabel[nexRole="pill"][nexTone="warning"]{background:{{warning.bg}};color:{{warning}}}
QDialog#VoucherTypeMaster QLabel[nexRole="pill"][nexTone="info"],QDialog#VoucherTypeMaster QLabel[nexRole="pill"][nexTone="doc"]{background:{{info.bg}};color:{{info}}}
QDialog#VoucherTypeMaster QLabel[nexRole="pill"][nexTone="register"]{background:{{success.bg}};color:{{success}}}
QDialog#VoucherTypeMaster QLabel[nexRole="pill"][nexTone="numbering"],QDialog#VoucherTypeMaster QLabel[nexRole="pill"][nexTone="muted"]{background:{{surface.alt}};color:{{text.muted}}}
QDialog#VoucherTypeMaster QLabel[nexRole="pill"][nexTone="success"]{background:{{success.bg}};color:{{success}}}
QDialog#VoucherTypeMaster QLabel[nexRole="vtSection"]{color:{{info}};font-weight:700;padding-top:0px}
QDialog#VoucherTypeMaster QLabel#hdInherited{color:{{text.muted}};font-weight:600}
QDialog#VoucherTypeMaster QLabel[nexRole="vtSectionNote"]{color:{{info}};padding-top:1px}
QDialog#VoucherTypeMaster QLabel[nexRole="vtFieldLabel"]{color:{{text.muted}}}
QDialog#VoucherTypeMaster QWidget#vtFormBody QLineEdit,QDialog#VoucherTypeMaster QWidget#vtFormBody QComboBox{background:{{surface}};border:1px solid {{border}};border-radius:3px;padding:2px 8px;min-height:16px;color:{{text}}}
QDialog#VoucherTypeMaster QWidget#vtFormBody QLineEdit:focus,QDialog#VoucherTypeMaster QWidget#vtFormBody QComboBox:focus{border:1px solid {{primary}}}
QDialog#VoucherTypeMaster QWidget#vtFormBody QComboBox:disabled{color:{{text}}}
QDialog#VoucherTypeMaster QWidget#vtFormBody QComboBox#cboDesign[vtFromBase="true"],QDialog#VoucherTypeMaster QWidget#vtFormBody QComboBox#cboDesign[vtFromBase="true"]:disabled{color:{{text.muted}}}
QDialog#VoucherTypeMaster QWidget#vtFormBody QLineEdit[vtLocked="true"]{background:{{surface.alt}};color:{{text.muted}}}
QDialog#VoucherTypeMaster QLineEdit#edtCopies{background:{{surface.alt}};color:{{text.muted}}}
QDialog#VoucherTypeMaster QLabel#lblChildrenList{color:{{text}}}
QDialog#VoucherTypeMaster QCheckBox{color:{{text}}}
QDialog#VoucherTypeMaster QFrame#vtPreview{background:{{info.bg}};border:1px solid {{border}};border-radius:6px}
QDialog#VoucherTypeMaster QFrame#vtPreview QLabel{background:transparent}
QDialog#VoucherTypeMaster QLabel[nexRole="vtStripCap"]{color:{{info}};font-weight:700}
QDialog#VoucherTypeMaster QLabel#lblPrevSample{color:{{info}};font-family:"DejaVu Sans Mono", "Consolas", monospace;font-weight:700}
QDialog#VoucherTypeMaster QProgressBar#barLength{background:{{border}};border:none;border-radius:4px}
QDialog#VoucherTypeMaster QProgressBar#barLength::chunk{background:{{success}};border-radius:4px}
QDialog#VoucherTypeMaster QProgressBar#barLength[nexTone="danger"]::chunk{background:{{danger}}}
QDialog#VoucherTypeMaster QLabel#lblLen{color:{{success}};font-weight:700}
QDialog#VoucherTypeMaster QLabel#lblLen[nexTone="danger"]{color:{{danger}}}
QDialog#VoucherTypeMaster QLabel[nexRole="vtCheck"]{color:{{text}}}
QDialog#VoucherTypeMaster QLabel[nexRole="vtCheck"][nexTone="warning"]{color:{{warning}}}
QDialog#VoucherTypeMaster QLabel[nexRole="vtCheck"][nexTone="danger"]{color:{{danger}};font-weight:600}
QDialog#VoucherTypeMaster QLabel#lblCounters{color:{{text}}}
QDialog#VoucherTypeMaster QFrame#vtScreenNote{background:{{surface.alt}};border:1px solid {{border}};border-radius:6px}
QDialog#VoucherTypeMaster QFrame#vtScreenNote QLabel{background:transparent}
QDialog#VoucherTypeMaster QLabel#lblPrintedAs{color:{{text}};font-family:"DejaVu Sans Mono", "Consolas", monospace;font-weight:700}
QDialog#VoucherTypeMaster QLabel#lblScreenNote{color:{{text.muted}}}
QDialog#VoucherTypeMaster QLabel[nexRole="vtNoLayout"]{background:{{warning.bg}};color:{{warning}};font-weight:600;padding:2px 8px;border-radius:9px}
QDialog#VoucherTypeMaster QFrame#vtInherited{background:{{surface.alt}};border:1px solid {{border}};border-radius:6px}
QDialog#VoucherTypeMaster QFrame#vtInherited QLabel{background:transparent}
QDialog#VoucherTypeMaster QLabel#lblInherited{color:{{text}}}
QDialog#VoucherTypeMaster QLabel#lblInheritedTally{color:{{text.muted}}}
QDialog#VoucherTypeMaster QPushButton#btnCancel{background:{{surface}};color:{{text}};border:1px solid {{border}};border-radius:4px;padding:6px 14px;font-weight:600}
QDialog#VoucherTypeMaster QPushButton#btnCancel:disabled,QDialog#VoucherTypeMaster QPushButton#btnSave:disabled{color:{{text.muted}};background:{{surface.alt}};border:1px solid {{border}}}
QDialog#SaleBillEntry QComboBox#cboVchrType QAbstractItemView{background:{{surface}};color:{{text}};font-size:12px;selection-background-color:{{primary.soft}};selection-color:{{text}}}
QDialog#SaleBillEntry QComboBox#cboVchrType QHeaderView::section{background:{{surface.alt}};color:{{text.muted}};font-size:11px;font-weight:600;border:none;border-bottom:1px solid {{border}};padding:3px 6px}
QDialog#SaleBillEntry QLineEdit#txtVchrTypeLocked{background:{{surface.alt}};color:{{text.muted}}}
QDialog#SaleBillEntry QComboBox#cboVchrType QTableView::item:selected{background:{{primary.soft}};color:{{text}}}
QDialog#DeliveryNoteEntry,QWidget QDialog#DeliveryNoteEntry{background-color:{{surface}}}
QDialog#DeliveryNoteEntry QLabel#lblFormTitle{font-size:20px;font-weight:bold;color:{{text}}}
QDialog#DeliveryNoteEntry QLabel#lblSubtitle{color:{{text.muted}};font-size:12px}
QDialog#DeliveryNoteEntry QLabel#lblStatus{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:{{warning}};background:{{warning.bg}}}
QDialog#DeliveryNoteEntry QLabel#lblStatus[nexTone="draft"]{color:{{warning}};background:{{warning.bg}}}
QDialog#DeliveryNoteEntry QLabel#lblStatus[nexTone="posted"]{color:{{success}};background:{{success.bg}}}
QDialog#DeliveryNoteEntry QLabel#lblStatus[nexTone="cancelled"]{color:{{danger}};background:{{danger.bg}}}
QDialog#DeliveryNoteEntry QLabel#lblGoodsBackChip{font-size:10px;font-weight:bold;padding:3px 10px;border-radius:10px;color:{{info}};background:{{info.bg}};border:1px solid {{info}}}
QDialog#DeliveryNoteEntry QFrame#frameToolbar QPushButton{padding:5px 12px;border:1px solid {{border}};border-radius:6px;background:{{surface}};color:{{text}}}
QDialog#DeliveryNoteEntry QFrame#frameToolbar QPushButton:hover{background:{{surface.alt}}}
QDialog#DeliveryNoteEntry QFrame#frameToolbar QPushButton:disabled{color:{{text.muted}};background:{{surface.alt}};border:1px solid {{surface.alt}}}
QDialog#DeliveryNoteEntry QFrame#frameScan{background:{{primary.softer}};border:2px solid {{primary}};border-radius:6px}
QDialog#DeliveryNoteEntry QFrame#frameScan QLabel{background:transparent}
QDialog#DeliveryNoteEntry QLabel#lblScanCaption,QDialog#DeliveryNoteEntry QLabel#lblLastScanCaption{color:{{primary}};font-weight:bold;font-size:11px}
QDialog#DeliveryNoteEntry QLabel#lblScanDevice,QDialog#DeliveryNoteEntry QLabel#lblScanHint,QDialog#DeliveryNoteEntry QLabel#lblScanRules{color:{{text.muted}};font-size:10px}
QDialog#DeliveryNoteEntry QLineEdit#txtScan{min-height:26px;padding:2px 8px;border:1px solid {{primary}};border-radius:4px;background:{{surface}};font-size:13px}
QDialog#DeliveryNoteEntry QLabel#lblLastScan{font-weight:bold;color:{{text}}}
QDialog#DeliveryNoteEntry QLabel#lblLastScan[nexTone="success"]{color:{{success}}}
QDialog#DeliveryNoteEntry QLabel#lblLastScan[nexTone="danger"]{color:{{danger}}}
QDialog#DeliveryNoteEntry QFrame#framePosted{background:{{surface.alt}};border:1px solid {{border}};border-radius:6px}
QDialog#DeliveryNoteEntry QFrame#framePosted QLabel{background:transparent;color:{{text}}}
QDialog#DeliveryNoteEntry QLabel#lblPostedHead{font-weight:bold}
QDialog#DeliveryNoteEntry QLabel#lblPostedLine,QDialog#DeliveryNoteEntry QLabel#lblPostedHint{color:{{text.muted}}}
QDialog#DeliveryNoteEntry QLabel#lblPostedHint[nexTone="warning"]{color:{{warning}}}
QDialog#DeliveryNoteEntry QLabel#lblPostedHint[nexTone="danger"]{color:{{danger}}}
QDialog#DeliveryNoteEntry QLabel#lblPostedBillsCaption{color:{{text.muted}};font-size:11px;font-weight:bold}
QDialog#DeliveryNoteEntry QLabel#lblPostedBillNo{font-weight:bold}
QDialog#DeliveryNoteEntry QLabel#lblPostedBillCust,QDialog#DeliveryNoteEntry QLabel#lblPostedBillLeft{color:{{text.muted}}}
QDialog#DeliveryNoteEntry QLabel#lblPostedBillStatus{font-size:10px;font-weight:bold;padding:2px 8px;border-radius:8px;color:{{text.muted}};background:{{surface}}}
QDialog#DeliveryNoteEntry QLabel#lblPostedBillStatus[nexTone="delivered"]{color:{{success}};background:{{success.bg}}}
QDialog#DeliveryNoteEntry QLabel#lblPostedBillStatus[nexTone="part"]{color:{{info}};background:{{info.bg}}}
QDialog#DeliveryNoteEntry QLabel#lblPostedBillStatus[nexTone="pending"]{color:{{warning}};background:{{warning.bg}}}
QDialog#DeliveryNoteEntry QLabel#lblNoteSection,QDialog#DeliveryNoteEntry QLabel#lblBillsCaption{color:{{primary}};font-weight:bold;font-size:12px}
QDialog#DeliveryNoteEntry QLabel#lblNoteHint{color:{{text.muted}};font-family:monospace;font-size:10px}
QDialog#DeliveryNoteEntry QLabel[cap="true"]{color:{{text.muted}}}
QDialog#DeliveryNoteEntry QLineEdit:read-only{background:{{surface.alt}};color:{{text.muted}}}
QDialog#DeliveryNoteEntry QLineEdit:disabled,QDialog#DeliveryNoteEntry QComboBox:disabled{background-color:{{surface.alt}};color:{{text.muted}}}
QDialog#DeliveryNoteEntry QFrame#frameMode QPushButton{padding:4px 14px;border:1px solid {{border}};background:{{surface}};color:{{text}};font-weight:bold;border-radius:0px}
QDialog#DeliveryNoteEntry QFrame#frameMode QPushButton#btnModeSelf{border-top-left-radius:4px;border-bottom-left-radius:4px}
QDialog#DeliveryNoteEntry QFrame#frameMode QPushButton#btnModeTransporter{border-top-right-radius:4px;border-bottom-right-radius:4px}
QDialog#DeliveryNoteEntry QFrame#frameMode QPushButton:checked{background:{{primary}};color:{{on.primary}};border:1px solid {{primary}}}
QDialog#DeliveryNoteEntry QFrame#frameMode QPushButton:disabled{color:{{text.muted}}}
QDialog#DeliveryNoteEntry QFrame#frameMode QPushButton:checked:disabled{background:{{primary.soft}};color:{{primary}}}
QDialog#DeliveryNoteEntry NexDropdownMulti QFrame#nexTokenFrame{border:1px solid {{border}};border-radius:4px;background:{{surface}}}
QDialog#DeliveryNoteEntry NexDropdownMulti QFrame#nexTokenFrame:disabled{background:{{surface.alt}}}
QDialog#DeliveryNoteEntry QFrame#nexTokenFrame QLineEdit{background:transparent;border:none;min-width:24px;max-width:48px}
QDialog#DeliveryNoteEntry QFrame#nexChip{background:{{danger.bg}};border:1px solid {{border}};border-radius:10px}
QDialog#DeliveryNoteEntry QFrame#nexChip QLabel{color:{{danger}}}
QDialog#DeliveryNoteEntry QFrame#billChip{background:{{surface.alt}};border:1px solid {{border}};border-radius:12px}
QDialog#DeliveryNoteEntry QFrame#billChip QLabel#billChipText{background:transparent;color:{{text}}}
QDialog#DeliveryNoteEntry QFrame#billChip QToolButton#billChipRemove{border:none;background:transparent;color:{{text.muted}};font-weight:bold;padding:0px 4px}
QDialog#DeliveryNoteEntry QFrame#billChip QToolButton#billChipRemove:hover{color:{{danger}}}
QDialog#DeliveryNoteEntry QPushButton#btnAddBill{padding:4px 14px;border:1px solid {{border}};border-radius:6px;background:{{surface}}}
QDialog#DeliveryNoteEntry QLabel#lblLoadCaption{color:{{primary}};font-weight:bold;font-size:12px}
QDialog#DeliveryNoteEntry QLabel#lblLoadLive{color:{{text.muted}};font-family:monospace;font-size:10px}
QDialog#DeliveryNoteEntry QFrame#frameLoadCard{background:{{surface}};border:1px solid {{border}};border-radius:6px}
QDialog#DeliveryNoteEntry QFrame#frameLoadCard QLabel{background:transparent;color:{{text}}}
QDialog#DeliveryNoteEntry QLabel#lblLoadVehicle{font-weight:bold}
QDialog#DeliveryNoteEntry QLabel#lblLoadType,QDialog#DeliveryNoteEntry QLabel#lblLoadCapacity,QDialog#DeliveryNoteEntry QLabel#lblLoadOf,QDialog#DeliveryNoteEntry QLabel#lblLoadAmber,QDialog#DeliveryNoteEntry QLabel#lblLoadNote{color:{{text.muted}};font-size:11px}
QDialog#DeliveryNoteEntry QLabel#lblLoadKg{font-size:22px;font-weight:bold;color:{{text}}}
QDialog#DeliveryNoteEntry QLabel#lblLoadKg[nexTone="success"]{color:{{success}}}
QDialog#DeliveryNoteEntry QLabel#lblLoadKg[nexTone="warning"]{color:{{warning}}}
QDialog#DeliveryNoteEntry QLabel#lblLoadKg[nexTone="danger"]{color:{{danger}}}
QDialog#DeliveryNoteEntry QLabel#lblLoadPercent{font-size:11px;color:{{text.muted}}}
QDialog#DeliveryNoteEntry QLabel#lblLoadPercent[nexTone="warning"]{color:{{warning}}}
QDialog#DeliveryNoteEntry QLabel#lblLoadPercent[nexTone="danger"]{color:{{danger}}}
QDialog#DeliveryNoteEntry QLabel#lblLoadPercent[nexTone="success"]{color:{{success}}}
QDialog#DeliveryNoteEntry QProgressBar#barLoad{border:none;border-radius:4px;background:{{surface.alt}};min-height:8px;max-height:8px}
QDialog#DeliveryNoteEntry QProgressBar#barLoad::chunk{border-radius:4px;background:{{text.muted}}}
QDialog#DeliveryNoteEntry QProgressBar#barLoad[nexTone="success"]::chunk{background:{{success}}}
QDialog#DeliveryNoteEntry QProgressBar#barLoad[nexTone="warning"]::chunk{background:{{warning}}}
QDialog#DeliveryNoteEntry QProgressBar#barLoad[nexTone="danger"]::chunk{background:{{danger}}}
QDialog#DeliveryNoteEntry QFrame#frameLoadCard QLabel[cap="true"]{color:{{text.muted}};font-size:11px}
QDialog#DeliveryNoteEntry QPushButton#btnRouteOrder:disabled{color:{{text.muted}};background:{{surface.alt}};border:1px solid {{border}};border-radius:6px}
QDialog#DeliveryNoteEntry QLabel#lblGridHint,QDialog#DeliveryNoteEntry QLabel#lblKeysHint{color:{{text.muted}};font-size:11px}
QDialog#DeliveryNoteEntry QFrame#frameButtons{background:{{surface}};border-top:1px solid {{border}}}
QDialog#DeliveryNoteEntry QPushButton#btnGoodsBack:enabled{border:2px solid {{primary}};color:{{primary}};font-weight:bold}
QDialog#DeliveryNoteEntry DeliveryNoteGrid#tblLines{qproperty-strongWeight:700}
QDialog#DeliveryNotePickDialog,QDialog#DeliveryGoodsBackDialog{background-color:{{surface}}}
QDialog#DeliveryNotePickDialog QLabel#lblPickTitle,QDialog#DeliveryGoodsBackDialog QLabel#lblGbTitle{color:{{primary}};font-weight:bold;font-size:13px}
QDialog#DeliveryNotePickDialog QLabel#lblPickSub,QDialog#DeliveryNotePickDialog QLabel#lblPickHint,QDialog#DeliveryGoodsBackDialog QLabel#lblGbSub,QDialog#DeliveryGoodsBackDialog QLabel#lblGbKeys,QDialog#DeliveryGoodsBackDialog QLabel#lblGbNote{color:{{text.muted}};font-size:11px}
QDialog#DeliveryGoodsBackDialog QLabel#lblGbHint{color:{{text}}}
QDialog#DeliveryGoodsBackDialog QLabel[cap="true"]{color:{{text.muted}}}
QDialog#DeliveryGoodsBackDialog QLineEdit:read-only{background:{{surface.alt}};color:{{text.muted}}}
QDialog#DeliveryGoodsBackDialog QLineEdit#txtGoodsBackReason{border:1px solid {{primary}}}
QDialog#DeliveryGoodsBackDialog QFrame#frameGoodsBackEffect{background:{{primary.softer}};border:1px solid {{primary.soft.border}};border-radius:6px}
QDialog#DeliveryGoodsBackDialog QFrame#frameGoodsBackEffect QLabel{background:transparent;color:{{text}}}
QDialog#DeliveryGoodsBackDialog QLabel#lblEffectTitle{color:{{primary}};font-weight:bold;font-size:11px}
QDialog#DeliveryNoteEntry QLabel#lblPostedBack{font-weight:bold}
QDialog#DeliveryNoteEntry QLabel#lblPostedBack[nexTone="warning"]{color:{{warning}}}
QDialog#DeliveryNoteEntry QLabel#lblPostedBack[nexTone="danger"]{color:{{danger}}}
QDialog#PendingDeliveriesEntry,QWidget QDialog#PendingDeliveriesEntry{background-color:{{surface}}}
QDialog#PendingDeliveriesEntry QLabel#lblFormTitle{font-size:20px;font-weight:bold;color:{{text}}}
QDialog#PendingDeliveriesEntry QLabel#lblSubtitle{color:{{text.muted}};font-size:12px}
QDialog#PendingDeliveriesEntry QLabel#lblPill{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:{{warning}};background:{{warning.bg}}}
QDialog#PendingDeliveriesEntry QPushButton#btnTabBills,QDialog#PendingDeliveriesEntry QPushButton#btnTabItems{border:none;border-bottom:2px solid transparent;background:transparent;padding:6px 14px;font-weight:bold;color:{{text.muted}}}
QDialog#PendingDeliveriesEntry QPushButton#btnTabBills:checked,QDialog#PendingDeliveriesEntry QPushButton#btnTabItems:checked{color:{{primary}};border-bottom:2px solid {{primary}}}
QDialog#PendingDeliveriesEntry QLabel#lblBeatsCaption,QDialog#PendingDeliveriesEntry QLabel#lblStatusCaption,QDialog#PendingDeliveriesEntry QLabel#lblLinesCaption{color:{{primary}};font-weight:bold;font-size:12px}
QDialog#PendingDeliveriesEntry QLabel#lblBeatsSub,QDialog#PendingDeliveriesEntry QLabel#lblStatusSub,QDialog#PendingDeliveriesEntry QLabel#lblLinesSub{color:{{text.muted}};font-family:monospace;font-size:10px}
QDialog#PendingDeliveriesEntry QLabel#lblBeatsHint,QDialog#PendingDeliveriesEntry QLabel#lblStatusNote,QDialog#PendingDeliveriesEntry QLabel#lblBillsHint,QDialog#PendingDeliveriesEntry QLabel#lblItemsHint,QDialog#PendingDeliveriesEntry QLabel#lblKeysHint{color:{{text.muted}};font-size:11px}
QDialog#PendingDeliveriesEntry QTreeWidget#treeBeats{border:1px solid {{border}};background:{{surface}}}
QDialog#PendingDeliveriesEntry SaleOrderDeskBeats#treeBeats{qproperty-cityWeight:700}
QDialog#PendingDeliveriesEntry QFrame#frameBeatTotal{background:{{surface.alt}};border:1px solid {{border}};border-radius:4px}
QDialog#PendingDeliveriesEntry QFrame#frameBeatTotal QLabel{background:transparent;font-weight:bold;color:{{text}}}
QDialog#PendingDeliveriesEntry QFrame#frameBeatTotal QLabel#lblBeatTotalCap{color:{{text.muted}};font-weight:normal}
QDialog#PendingDeliveriesEntry QLabel[nexTone="na"],QDialog#PendingDeliveriesEntry QLabel[nexTone="out"]{font-size:9px;font-weight:bold;padding:2px 6px;border-radius:7px;color:{{text.muted}};background:{{surface.alt}}}
QDialog#PendingDeliveriesEntry QLabel[nexTone="pending"]{font-size:9px;font-weight:bold;padding:2px 6px;border-radius:7px;color:{{warning}};background:{{warning.bg}}}
QDialog#PendingDeliveriesEntry QLabel[nexTone="part"]{font-size:9px;font-weight:bold;padding:2px 6px;border-radius:7px;color:{{info}};background:{{info.bg}}}
QDialog#PendingDeliveriesEntry QLabel[nexTone="delivered"]{font-size:9px;font-weight:bold;padding:2px 6px;border-radius:7px;color:{{success}};background:{{success.bg}}}
QDialog#PendingDeliveriesEntry QLabel#lblLegendTextOut{color:{{text.muted}}}
QDialog#PendingDeliveriesEntry QFrame#frameFilters{background:{{surface}};border:1px solid {{border}};border-radius:6px}
QDialog#PendingDeliveriesEntry QFrame#frameFilters QLabel[cap="true"]{color:{{text.muted}};font-size:11px;background:transparent}
QDialog#PendingDeliveriesEntry QFrame#frameFilters QCheckBox{color:{{text}}}
QDialog#PendingDeliveriesEntry QFrame[nexTone="new"],QDialog#PendingDeliveriesEntry QFrame[nexTone="amber"],QDialog#PendingDeliveriesEntry QFrame[nexTone="old"],QDialog#PendingDeliveriesEntry QFrame[nexTone="dc"]{background:{{surface}};border:1px solid {{border}};border-left:4px solid {{text}};border-radius:6px}
QDialog#PendingDeliveriesEntry QFrame[nexTone="amber"]{border-left:4px solid {{warning}}}
QDialog#PendingDeliveriesEntry QFrame[nexTone="old"]{border-left:4px solid {{danger}}}
QDialog#PendingDeliveriesEntry QFrame[nexTone="dc"]{border-left:4px solid {{info}}}
QDialog#PendingDeliveriesEntry QFrame[nexActive="true"]{background:{{primary.softer}};border-top:1px solid {{primary}};border-right:1px solid {{primary}};border-bottom:1px solid {{primary}}}
QDialog#PendingDeliveriesEntry QFrame#frameTile0 QLabel,QDialog#PendingDeliveriesEntry QFrame#frameTile1 QLabel,QDialog#PendingDeliveriesEntry QFrame#frameTile2 QLabel,QDialog#PendingDeliveriesEntry QFrame#frameTile3 QLabel{background:transparent;color:{{text.muted}};font-size:11px}
QDialog#PendingDeliveriesEntry QFrame#frameTile0 QLabel#lblTile0Big{color:{{text}};font-size:20px;font-weight:bold}
QDialog#PendingDeliveriesEntry QFrame#frameTile1 QLabel#lblTile1Big{color:{{warning}};font-size:20px;font-weight:bold}
QDialog#PendingDeliveriesEntry QFrame#frameTile2 QLabel#lblTile2Big{color:{{danger}};font-size:20px;font-weight:bold}
QDialog#PendingDeliveriesEntry QFrame#frameTile3 QLabel#lblTile3Big{color:{{info}};font-size:20px;font-weight:bold}
QDialog#PendingDeliveriesEntry QFrame#frameTotals{background:{{surface}};border:1px solid {{border}};border-radius:6px}
QDialog#PendingDeliveriesEntry QFrame#frameTotals QLabel{background:transparent;color:{{text}};font-weight:bold}
QDialog#PendingDeliveriesEntry QFrame#frameTotals QLabel[cap="true"]{color:{{text.muted}};font-weight:normal;font-size:11px}
QDialog#PendingDeliveriesEntry QFrame#frameTotals QLabel[nexTone="danger"]{color:{{danger}}}
QDialog#PendingDeliveriesEntry QFrame#frameButtons{background:{{surface}}}
QDialog#PendingDeliveriesEntry QFrame#frameButtons QPushButton:disabled{color:{{text.muted}}}
QDialog#PendingGodownDialog,QDialog#PendingModeDialog{background-color:{{surface}}}
QDialog#PendingGodownDialog QLabel#lblAskTitle,QDialog#PendingModeDialog QLabel#lblAskTitle{color:{{primary}};font-weight:bold;font-size:13px}
QDialog#PendingGodownDialog QLabel#lblAskBody,QDialog#PendingModeDialog QLabel#lblAskBody{color:{{text}}}
QDialog#PendingModeDialog QLabel#lblAskSub{color:{{text.muted}};font-size:11px}
QDialog#PendingModeDialog QLabel#lblModeChip{font-size:10px;font-weight:bold;padding:2px 8px;border-radius:8px}
QDialog#PendingModeDialog QLabel#lblModeChip[nexTone="pickup"]{color:{{success}};background:{{success.bg}}}
QDialog#PendingModeDialog QLabel#lblModeChip[nexTone="dispatch"]{color:{{info}};background:{{info.bg}}}
QDialog#PendingModeDialog QLineEdit#txtModeReason{border:1px solid {{primary}}}
QDialog#GodownPositionEntry,QWidget QDialog#GodownPositionEntry{background-color:{{surface}}}
QDialog#GodownPositionEntry QLabel#lblFormTitle{font-size:20px;font-weight:bold;color:{{text}}}
QDialog#GodownPositionEntry QLabel#lblSubtitle{color:{{text.muted}};font-size:12px}
QDialog#GodownPositionEntry QLabel#lblTodayPill{font-size:11px;font-weight:bold;padding:3px 10px;border-radius:10px;color:{{info}};background:{{info.bg}}}
QDialog#GodownPositionEntry QLabel#lblAsOfPill{font-size:11px;padding:3px 10px;border-radius:10px;color:{{text}};background:{{surface.alt}}}
QDialog#GodownPositionEntry QFrame#frameFilters{background:{{surface}};border:1px solid {{border}};border-radius:6px}
QDialog#GodownPositionEntry QFrame#frameFilters QLabel{background:transparent}
QDialog#GodownPositionEntry QLabel[cap="true"]{color:{{text.muted}}}
QDialog#GodownPositionEntry QLabel#lblFiltersCap{color:{{text.muted}};font-size:11px;font-weight:bold}
QDialog#GodownPositionEntry QLabel#lblFilters{color:{{text}};font-size:11px}
QDialog#GodownPositionEntry QLabel#lblFiltersHint{color:{{text.muted}};font-size:11px}
QDialog#GodownPositionEntry QLabel#lblStale{color:{{warning}};background:{{warning.bg}};border:1px solid {{warning}};border-radius:4px;padding:4px 10px;font-weight:bold}
QDialog#GodownPositionEntry NexTable#tblRows[nexTone="stale"]{color:{{text.muted}}}
QDialog#GodownPositionEntry QFrame[nexTone="physical"],QDialog#GodownPositionEntry QFrame[nexTone="bnd"],QDialog#GodownPositionEntry QFrame[nexTone="owned"],QDialog#GodownPositionEntry QFrame[nexTone="reserved"],QDialog#GodownPositionEntry QFrame[nexTone="short"],QDialog#GodownPositionEntry QFrame[nexTone="challan"]{background:{{surface}};border:1px solid {{border}};border-left:4px solid {{text}};border-radius:6px}
QDialog#GodownPositionEntry QFrame[nexTone="bnd"]{border-left:4px solid {{warning}}}
QDialog#GodownPositionEntry QFrame[nexTone="reserved"]{border-left:4px solid {{success}}}
QDialog#GodownPositionEntry QFrame[nexTone="short"]{border-left:4px solid {{danger}}}
QDialog#GodownPositionEntry QFrame[nexTone="challan"]{border-left:4px solid {{info}}}
QDialog#GodownPositionEntry QFrame[nexTone] QLabel{background:transparent;color:{{text.muted}};font-size:11px}
QDialog#GodownPositionEntry QFrame#frameTile0 QLabel#lblTile0Big,QDialog#GodownPositionEntry QFrame#frameTile2 QLabel#lblTile2Big{color:{{text}};font-size:20px;font-weight:bold}
QDialog#GodownPositionEntry QFrame#frameTile1 QLabel#lblTile1Big{color:{{warning}};font-size:20px;font-weight:bold}
QDialog#GodownPositionEntry QFrame#frameTile3 QLabel#lblTile3Big{color:{{success}};font-size:20px;font-weight:bold}
QDialog#GodownPositionEntry QFrame#frameTile4 QLabel#lblTile4Big{color:{{danger}};font-size:20px;font-weight:bold}
QDialog#GodownPositionEntry QFrame#frameTile5 QLabel#lblTile5Big{color:{{info}};font-size:20px;font-weight:bold}
QDialog#GodownPositionEntry QLabel#lblGridCaption,QDialog#GodownPositionEntry QLabel#lblBehindCaption,QDialog#GodownPositionEntry QLabel#lblSumCaption{color:{{primary}};font-weight:bold;font-size:12px}
QDialog#GodownPositionEntry QLabel#lblGridSub,QDialog#GodownPositionEntry QLabel#lblBehindSub{color:{{text.muted}};font-family:monospace;font-size:10px}
QDialog#GodownPositionEntry QLabel#lblTie{font-size:11px;color:{{text.muted}}}
QDialog#GodownPositionEntry QLabel#lblTie[nexTone="success"]{color:{{success}}}
QDialog#GodownPositionEntry QLabel#lblTie[nexTone="danger"]{color:{{danger}};font-weight:bold}
QDialog#GodownPositionEntry QLabel#lblBehindHint,QDialog#GodownPositionEntry QLabel#lblKeysHint{color:{{text.muted}};font-size:11px}
QDialog#GodownPositionEntry QFrame#frameSumCard{background:{{surface}};border:1px solid {{border}};border-radius:6px}
QDialog#GodownPositionEntry QFrame#frameSumCard QLabel{background:transparent;color:{{text}}}
QDialog#GodownPositionEntry QLabel#lblSumBndCap,QDialog#GodownPositionEntry QLabel#lblSumBnd{color:{{warning}}}
QDialog#GodownPositionEntry QLabel#lblSumPhysicalCap{font-weight:bold}
QDialog#GodownPositionEntry QLabel#lblSumPhysical{font-weight:bold;font-size:16px;color:{{primary}}}
QDialog#GodownPositionEntry QLabel#lblSumReservedCap,QDialog#GodownPositionEntry QLabel#lblSumReserved{color:{{success}}}
QDialog#GodownPositionEntry QLabel#lblSumFreeCap,QDialog#GodownPositionEntry QLabel#lblSumFree{font-weight:bold}
QDialog#GodownPositionEntry QLabel#lblByLotCap{color:{{text.muted}};font-size:11px;font-weight:bold}
QDialog#GodownPositionEntry QFrame#frameButtons{background:{{surface}};border-top:1px solid {{border}}}
QDialog#GodownPositionMore{background-color:{{surface}}}
QDialog#GodownPositionMore QLabel#lblMoreTitle{color:{{primary}};font-weight:bold;font-size:13px}
QDialog#GodownPositionMore QLabel[cap="true"]{color:{{text.muted}}}
QDialog#GodownPositionMore QLabel#lblMoreNote{color:{{text.muted}};font-size:11px}
QDialog#SaleBillEntry QPushButton#lblDeliveryChip{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:{{info}};background:{{info.bg}};border:1px solid {{info}}}
QDialog#SaleBillEntry QPushButton#lblDeliveryChip[nexTone="pending"]{color:{{warning}};background:{{warning.bg}};border:1px solid {{warning}}}
QDialog#SaleBillEntry QPushButton#lblDeliveryChip[nexTone="part"]{color:{{info}};background:{{info.bg}};border:1px solid {{info}}}
QDialog#SaleBillEntry QPushButton#lblDeliveryChip[nexTone="delivered"]{color:{{success}};background:{{success.bg}};border:1px solid {{success}}}
QDialog#SaleBillEntry QPushButton#lblDeliveryChip[nexTone="returned"]{color:{{text.muted}};background:{{surface.alt}};border:1px solid {{border}}}
QDialog#SaleBillEntry QPushButton#lblDeliveryChip:hover{background:{{surface.alt}}}
QDialog#SaleBillEntry QLabel#lblDeliveryModeHint{color:{{text.muted}};font-size:11px}
QDialog#SaleBillEntry QGroupBox#grpDeliveryBox{background:{{surface}};border:1px solid {{border}};border-radius:8px}
QDialog#SaleBillEntry QGroupBox#grpDeliveryBox QLabel{color:{{text}};font-weight:normal}
QDialog#SaleBillEntry QGroupBox#grpDeliveryBox QLabel#lblDlvCaption{color:{{text.muted}};font-weight:bold;font-size:11px}
QDialog#SaleBillEntry QGroupBox#grpDeliveryBox QLabel#lblDlvGivenCap,QDialog#SaleBillEntry QGroupBox#grpDeliveryBox QLabel#lblDlvLeftCap,QDialog#SaleBillEntry QGroupBox#grpDeliveryBox QLabel#lblDlvNextCap,QDialog#SaleBillEntry QGroupBox#grpDeliveryBox QLabel#lblDlvStatusCap{color:{{text.muted}}}
QDialog#SaleBillEntry QGroupBox#grpDeliveryBox QLabel#lblDlvStatus{color:{{text.muted}}}
QDialog#BillDeliveriesDialog{background-color:{{surface}}}
QDialog#BillDeliveriesDialog QLabel#lblDeliveriesTitle{color:{{primary}};font-weight:bold;font-size:13px}
QDialog#BillDeliveriesDialog QLabel#lblDeliveriesHint{color:{{text.muted}};font-size:11px}
QDialog#PhysicalStockEntry QFrame#frameLineInfo QLabel{background:transparent;color:{{text}}}
QDialog#SaleReturnEntry QFrame#frameServerFacts QLabel#lblFactDelivery{color:{{info}}}
QDialog#VoucherTypeMaster QLabel#lblDeliveryHint{color:{{text.muted}}}
QDialog#VoucherTypeMaster QComboBox#cboDeliveryMode{min-width:160px}
QDialog#DeliveryChallanEntry,QWidget QDialog#DeliveryChallanEntry{background-color:{{surface}}}
QDialog#DeliveryChallanEntry QLabel#lblFormTitle{font-size:20px;font-weight:bold;color:{{text}}}
QDialog#DeliveryChallanEntry QLabel#lblSubtitle{color:{{text.muted}};font-size:12px}
QDialog#DeliveryChallanEntry QLabel#lblStatus,QDialog#DeliveryChallanEntry QLabel#lblFulfil{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:{{warning}};background:{{warning.bg}}}
QDialog#DeliveryChallanEntry QLabel#lblStatus[nexTone="draft"]{color:{{warning}};background:{{warning.bg}}}
QDialog#DeliveryChallanEntry QLabel#lblStatus[nexTone="posted"]{color:{{success}};background:{{success.bg}}}
QDialog#DeliveryChallanEntry QLabel#lblStatus[nexTone="cancelled"]{color:{{danger}};background:{{danger.bg}}}
QDialog#DeliveryChallanEntry QLabel#lblStatus[nexTone="amending"]{color:{{info}};background:{{info.bg}}}
QDialog#DeliveryChallanEntry QLabel#lblFulfil[nexTone="open"]{color:{{info}};background:{{info.bg}}}
QDialog#DeliveryChallanEntry QLabel#lblFulfil[nexTone="partial"]{color:#6D28D9;background:#EDE9FE}
QDialog#DeliveryChallanEntry QLabel#lblFulfil[nexTone="billed"]{color:{{success}};background:{{success.bg}}}
QDialog#DeliveryChallanEntry QLabel#lblFulfil[nexTone="returned"]{color:{{warning}};background:{{warning.bg}}}
QDialog#DeliveryChallanEntry QLabel#lblFulfil[nexTone="closed"]{color:{{text.muted}};background:{{surface.alt}}}
QDialog#DeliveryChallanEntry QLabel#lblFulfil[nexTone="amber"]{color:{{warning}};background:{{warning.bg}};border:1px solid {{warning}};padding:2px 11px}
QDialog#DeliveryChallanEntry QLabel#lblFulfil[nexTone="red"]{color:{{danger}};background:{{danger.bg}};border:1px solid {{danger}};padding:2px 11px}
QDialog#DeliveryChallanEntry QFrame#frameToolbar QPushButton{padding:5px 12px;border:1px solid {{border}};border-radius:6px;background:{{surface}};color:{{text}}}
QDialog#DeliveryChallanEntry QFrame#frameToolbar QPushButton:hover{background:{{surface.alt}}}
QDialog#DeliveryChallanEntry QFrame#frameToolbar QPushButton:disabled{color:{{text.muted}};background:{{surface.alt}};border:1px solid {{surface.alt}}}
QDialog#DeliveryChallanEntry QFrame#frameToolbar QPushButton[nexTone="act"]{border:1px solid {{danger}};color:{{danger}};font-weight:bold}
QDialog#DeliveryChallanEntry QLabel#lblToolbarNote{color:{{text.muted}};font-size:11px}
QDialog#DeliveryChallanEntry QLabel#lblChallanSection,QDialog#DeliveryChallanEntry QLabel#lblLinesSection{color:{{primary}};font-weight:bold;font-size:12px}
QDialog#DeliveryChallanEntry QLabel#lblChallanHint,QDialog#DeliveryChallanEntry QLabel#lblLinesHint,QDialog#DeliveryChallanEntry QLabel#lblLineKeys{color:{{text.muted}};font-family:monospace;font-size:10px}
QDialog#DeliveryChallanEntry QLabel[cap="true"]{color:{{text.muted}}}
QDialog#DeliveryChallanEntry QLineEdit:read-only{background:{{surface.alt}};color:{{text.muted}}}
QDialog#DeliveryChallanEntry QLineEdit#txtShipTo:read-only,QDialog#DeliveryChallanEntry QLineEdit#txtTransport:read-only{background:{{surface}};color:{{text}}}
QDialog#DeliveryChallanEntry QLineEdit:disabled,QDialog#DeliveryChallanEntry QComboBox:disabled{background-color:{{surface.alt}};color:{{text.muted}}}
QDialog#DeliveryChallanEntry NexDropdownMulti QFrame#nexTokenFrame{border:1px solid {{border}};border-radius:4px;background:{{surface}}}
QDialog#DeliveryChallanEntry NexDropdownMulti QFrame#nexTokenFrame:disabled{background:{{surface.alt}}}
QDialog#DeliveryChallanEntry QFrame#nexTokenFrame QLineEdit{background:transparent;border:none;min-width:24px;max-width:48px}
QDialog#DeliveryChallanEntry QFrame#nexChip{background:{{danger.bg}};border:1px solid {{border}};border-radius:10px}
QDialog#DeliveryChallanEntry QFrame#nexChip QLabel{color:{{danger}}}
QDialog#DeliveryChallanEntry QFrame#nexChip QPushButton{color:{{danger}}}
QDialog#DeliveryChallanEntry QFrame#nexChip[nexRole="primaryChip"]{border:1px solid {{danger}}}
QDialog#DeliveryChallanEntry QFrame#frameFacts{background:{{surface.alt}};border:1px solid {{border}};border-radius:6px}
QDialog#DeliveryChallanEntry QFrame#frameFacts QLabel{background:transparent;color:{{text}}}
QDialog#DeliveryChallanEntry QLabel#lblFactBillToCap,QDialog#DeliveryChallanEntry QLabel#lblFactAddressCap,QDialog#DeliveryChallanEntry QLabel#lblFactOrdersCap,QDialog#DeliveryChallanEntry QLabel#lblFactChallansCap,QDialog#DeliveryChallanEntry QLabel#lblFactCreditCap,QDialog#DeliveryChallanEntry QLabel#lblFactEwayCap{color:{{text.muted}};font-size:10px;font-weight:bold}
QDialog#DeliveryChallanEntry QLabel#lblFactOrders,QDialog#DeliveryChallanEntry QLabel#lblEditBillTo{color:{{info}}}
QDialog#DeliveryChallanEntry QLabel#lblFactEway[nexTone="warning"]{color:{{warning}}}
QDialog#DeliveryChallanEntry QLabel#lblFactEway[nexTone="success"]{color:{{success}}}
QDialog#DeliveryChallanEntry QFrame#frameTotals{background:{{surface}};border:1px solid {{border}};border-radius:6px}
QDialog#DeliveryChallanEntry QFrame#frameTotals QLabel{background:transparent;color:{{text}}}
QDialog#DeliveryChallanEntry QLabel#lblValueCaption{color:{{text.muted}};font-size:11px;font-weight:bold}
QDialog#DeliveryChallanEntry QLabel#lblValue{font-size:22px;font-weight:bold;color:{{text}}}
QDialog#DeliveryChallanEntry QLabel#lblValueNote{color:{{text.muted}};font-size:10px}
QDialog#DeliveryChallanEntry QFrame#frameTotals QLabel[cap="true"]{color:{{text.muted}};font-size:11px}
QDialog#DeliveryChallanEntry QLabel#lblTotCost{font-weight:bold}
QDialog#DeliveryChallanEntry QLabel#lblSideLoad[nexTone="success"]{color:{{success}}}
QDialog#DeliveryChallanEntry QLabel#lblSideLoad[nexTone="warning"]{color:{{warning}}}
QDialog#DeliveryChallanEntry QLabel#lblSideLoad[nexTone="danger"]{color:{{danger}}}
QDialog#DeliveryChallanEntry QProgressBar#barLoad{border:none;border-radius:4px;background:{{surface.alt}};min-height:8px;max-height:8px}
QDialog#DeliveryChallanEntry QProgressBar#barLoad::chunk{border-radius:4px;background:{{text.muted}}}
QDialog#DeliveryChallanEntry QProgressBar#barLoad[nexTone="success"]::chunk{background:{{success}}}
QDialog#DeliveryChallanEntry QProgressBar#barLoad[nexTone="warning"]::chunk{background:{{warning}}}
QDialog#DeliveryChallanEntry QProgressBar#barLoad[nexTone="danger"]::chunk{background:{{danger}}}
QDialog#DeliveryChallanEntry QLabel#lblUsedOnCaption{color:{{primary}};font-weight:bold;font-size:11px}
QDialog#DeliveryChallanEntry QLabel#lblUsedOn{color:{{info}}}
QDialog#DeliveryChallanEntry QLabel#lblWhyGrey{color:{{text.muted}};font-size:11px}
QDialog#DeliveryChallanEntry QPushButton#btnNew,QDialog#DeliveryChallanEntry QPushButton#btnSaveDraft,QDialog#DeliveryChallanEntry QPushButton#btnEdit,QDialog#DeliveryChallanEntry QPushButton#btnCancelDoc,QDialog#DeliveryChallanEntry QPushButton#btnPrintDoc,QDialog#DeliveryChallanEntry QPushButton#btnShowList,QDialog#DeliveryChallanEntry QPushButton#btnClose{padding:6px 14px;border:1px solid {{border}};border-radius:6px;background:{{surface}};color:{{text}}}
QDialog#DeliveryChallanEntry QPushButton#btnPost{padding:6px 16px;border:1px solid {{primary}};border-radius:6px;background:{{primary}};color:{{on.primary}};font-weight:bold}
QDialog#DeliveryChallanEntry QPushButton#btnNew:disabled,QDialog#DeliveryChallanEntry QPushButton#btnSaveDraft:disabled,QDialog#DeliveryChallanEntry QPushButton#btnEdit:disabled,QDialog#DeliveryChallanEntry QPushButton#btnCancelDoc:disabled,QDialog#DeliveryChallanEntry QPushButton#btnPrintDoc:disabled,QDialog#DeliveryChallanEntry QPushButton#btnPost:disabled{color:{{text.muted}};background:{{surface.alt}};border:1px solid {{surface.alt}}}
QDialog#DcConvertPurposeDialog,QDialog#DcBillToDialog{background-color:{{surface}}}
QDialog#DcConvertPurposeDialog QLabel#lblConvertTitle,QDialog#DcBillToDialog QLabel#lblBillToTitle{color:{{primary}};font-weight:bold;font-size:13px}
QDialog#DcConvertPurposeDialog QLabel[cap="true"],QDialog#DcBillToDialog QLabel[cap="true"]{color:{{text.muted}}}
QDialog#DcConvertPurposeDialog QLineEdit:read-only{background:{{surface.alt}};color:{{text.muted}}}
QDialog#DcConvertPurposeDialog QLineEdit#txtRemark{border:1px solid {{primary}};border-radius:4px}
QDialog#DcConvertPurposeDialog QLabel#lblConvertNote,QDialog#DcBillToDialog QLabel#lblBillToNote{color:{{text.muted}};font-size:11px}
QDialog#DcConvertPurposeDialog QPushButton#btnConvert,QDialog#DcBillToDialog QPushButton#btnUse{padding:6px 16px;border:1px solid {{primary}};border-radius:6px;background:{{primary}};color:{{on.primary}};font-weight:bold}
QDialog#DcConvertPurposeDialog QPushButton#btnBack,QDialog#DcBillToDialog QPushButton#btnBack,QDialog#DcBillToDialog QPushButton#btnFromMaster{padding:6px 14px;border:1px solid {{border}};border-radius:6px;background:{{surface}};color:{{text}}}
QDialog#DcReturnEntry,QWidget QDialog#DcReturnEntry{background-color:{{surface}}}
QDialog#DcReturnEntry QLabel#lblFormTitle{font-size:20px;font-weight:bold;color:{{text}}}
QDialog#DcReturnEntry QLabel#lblSubtitle{color:{{text.muted}};font-size:12px}
QDialog#DcReturnEntry QLabel#lblStatus{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:{{warning}};background:{{warning.bg}}}
QDialog#DcReturnEntry QLabel#lblStatus[nexTone="draft"]{color:{{warning}};background:{{warning.bg}}}
QDialog#DcReturnEntry QLabel#lblStatus[nexTone="posted"]{color:{{success}};background:{{success.bg}}}
QDialog#DcReturnEntry QLabel#lblStatus[nexTone="cancelled"]{color:{{danger}};background:{{danger.bg}}}
QDialog#DcReturnEntry QFrame#frameToolbar QPushButton{padding:5px 12px;border:1px solid {{border}};border-radius:6px;background:{{surface}};color:{{text}}}
QDialog#DcReturnEntry QFrame#frameToolbar QPushButton:hover{background:{{surface.alt}}}
QDialog#DcReturnEntry QFrame#frameToolbar QPushButton:disabled{color:{{text.muted}};background:{{surface.alt}};border:1px solid {{surface.alt}}}
QDialog#DcReturnEntry QLabel#lblPostedNote{color:{{text.muted}};font-size:11px}
QDialog#DcReturnEntry QLabel#lblReturnSection,QDialog#DcReturnEntry QLabel#lblLinesSection{color:{{primary}};font-weight:bold;font-size:12px}
QDialog#DcReturnEntry QLabel#lblReturnHint,QDialog#DcReturnEntry QLabel#lblLinesHint,QDialog#DcReturnEntry QLabel#lblLineKeys{color:{{text.muted}};font-family:monospace;font-size:10px}
QDialog#DcReturnEntry QLabel[cap="true"]{color:{{text.muted}}}
QDialog#DcReturnEntry QLineEdit:read-only{background:{{surface.alt}};color:{{text.muted}}}
QDialog#DcReturnEntry QLineEdit#txtChallan{border:1px solid {{primary}};border-radius:4px}
QDialog#DcReturnEntry QLineEdit#txtChallan:read-only{background:{{surface}};color:{{text}};border:1px solid {{border}}}
QDialog#DcReturnEntry QLineEdit#txtTransport:read-only{background:{{surface}};color:{{text}}}
QDialog#DcReturnEntry QLineEdit:disabled,QDialog#DcReturnEntry QComboBox:disabled{background-color:{{surface.alt}};color:{{text.muted}}}
QDialog#DcReturnEntry NexDropdownMulti QFrame#nexTokenFrame{border:1px solid {{border}};border-radius:4px;background:{{surface}}}
QDialog#DcReturnEntry NexDropdownMulti QFrame#nexTokenFrame:disabled{background:{{surface.alt}}}
QDialog#DcReturnEntry QFrame#nexTokenFrame QLineEdit{background:transparent;border:none;min-width:24px;max-width:48px}
QDialog#DcReturnEntry QFrame#nexChip{background:{{danger.bg}};border:1px solid {{border}};border-radius:10px}
QDialog#DcReturnEntry QFrame#nexChip QLabel{color:{{danger}}}
QDialog#DcReturnEntry QFrame#nexChip QPushButton{color:{{danger}}}
QDialog#DcReturnEntry QCheckBox#chkShowClosed{color:{{text}};spacing:6px}
QDialog#DcReturnEntry QFrame#frameFacts{background:{{surface.alt}};border:1px solid {{border}};border-radius:6px}
QDialog#DcReturnEntry QFrame#frameFacts QLabel{background:transparent;color:{{text}}}
QDialog#DcReturnEntry QLabel#lblFactChallanCap,QDialog#DcReturnEntry QLabel#lblFactSentCap,QDialog#DcReturnEntry QLabel#lblFactBilledCap,QDialog#DcReturnEntry QLabel#lblFactReturnedCap,QDialog#DcReturnEntry QLabel#lblFactOpenCap,QDialog#DcReturnEntry QLabel#lblFactDraftsCap,QDialog#DcReturnEntry QLabel#lblFactWindowCap{color:{{text.muted}};font-size:10px;font-weight:bold}
QDialog#DcReturnEntry QLabel#lblFactChallan[nexTone="warning"]{color:{{warning}}}
QDialog#DcReturnEntry QLabel#lblFactChallan[nexTone="danger"],QDialog#DcReturnEntry QLabel#lblFactWindow[nexTone="danger"]{color:{{danger}}}
QDialog#DcReturnEntry QLabel#lblFactBilled[nexTone="success"]{color:{{success}}}
QDialog#DcReturnEntry QLabel#lblFactOpen[nexTone="info"]{color:#6D28D9}
QDialog#DcReturnEntry QLabel#lblFactDrafts[nexTone="warning"]{color:{{warning}}}
QDialog#DcReturnEntry QLabel#lblFactWindow{color:{{text.muted}}}
QDialog#DcReturnEntry QFrame#frameCard{background:{{surface}};border:1px solid {{border}};border-radius:6px}
QDialog#DcReturnEntry QFrame#frameCard QLabel{background:transparent;color:{{text}}}
QDialog#DcReturnEntry QLabel#lblCostCaption{color:{{text.muted}};font-size:11px;font-weight:bold}
QDialog#DcReturnEntry QLabel#lblCostBack{font-size:22px;font-weight:bold;color:#6D28D9}
QDialog#DcReturnEntry QLabel#lblCostNote{color:{{text.muted}};font-size:10px}
QDialog#DcReturnEntry QFrame#frameCard QLabel[cap="true"]{color:{{text.muted}};font-size:11px}
QDialog#DcReturnEntry QLabel#lblAfterReturn[nexTone="info"]{color:#6D28D9;font-weight:bold}
QDialog#DcReturnEntry QLabel#lblVerbNote{color:{{text.muted}};font-size:11px}
QDialog#DcReturnEntry QPushButton#btnNew,QDialog#DcReturnEntry QPushButton#btnSaveDraft,QDialog#DcReturnEntry QPushButton#btnEdit,QDialog#DcReturnEntry QPushButton#btnCancelDoc,QDialog#DcReturnEntry QPushButton#btnShowList,QDialog#DcReturnEntry QPushButton#btnClose{padding:6px 14px;border:1px solid {{border}};border-radius:6px;background:{{surface}};color:{{text}}}
QDialog#DcReturnEntry QPushButton#btnPost{padding:6px 16px;border:1px solid {{primary}};border-radius:6px;background:{{primary}};color:{{on.primary}};font-weight:bold}
QDialog#DcReturnEntry QPushButton#btnNew:disabled,QDialog#DcReturnEntry QPushButton#btnSaveDraft:disabled,QDialog#DcReturnEntry QPushButton#btnEdit:disabled,QDialog#DcReturnEntry QPushButton#btnCancelDoc:disabled,QDialog#DcReturnEntry QPushButton#btnPost:disabled{color:{{text.muted}};background:{{surface.alt}};border:1px solid {{surface.alt}}}
QDialog#DcReturnPickDialog{background-color:{{surface}}}
QDialog#DcReturnPickDialog QLabel#lblPickTitle{color:{{primary}};font-weight:bold;font-size:13px}
QDialog#DcReturnPickDialog QLabel#lblPickSub,QDialog#DcReturnPickDialog QLabel#lblPickHint{color:{{text.muted}};font-size:11px}
QDialog#DcReturnPickDialog QLabel[cap="true"]{color:{{text.muted}}}
QDialog#DcReturnPickDialog QPushButton#btnPick{padding:6px 16px;border:1px solid {{primary}};border-radius:6px;background:{{primary}};color:{{on.primary}};font-weight:bold}
QDialog#DcReturnPickDialog QPushButton#btnPick:disabled{color:{{text.muted}};background:{{surface.alt}};border:1px solid {{surface.alt}}}
QDialog#DcReturnPickDialog QPushButton#btnBack{padding:6px 14px;border:1px solid {{border}};border-radius:6px;background:{{surface}};color:{{text}}}
QCheckBox::indicator:focus{width:11px;height:11px;border:2px solid {{primary}};border-radius:2px;background:{{surface}}}
QCheckBox::indicator:checked:focus{image:url(:/resources/assets/icons/check_black.svg)}
QCheckBox::indicator:indeterminate:focus{background:{{primary.soft}}}
QToolButton[nexRole="masterActionButton"][nexAction="copy"],QToolButton[nexRole="masterActionButton"][nexAction="clone"]{background-color:{{warning.bg}};color:{{warning}};border:1px solid {{warning.bg}}}
QToolButton[nexRole="masterActionButton"][nexAction="copy"]:hover,QToolButton[nexRole="masterActionButton"][nexAction="clone"]:hover{background-color:{{warning.bg}};border:1px solid {{warning}};color:{{warning}}}
QToolButton[nexRole="masterActionButton"][nexAction="copy"]:pressed,QToolButton[nexRole="masterActionButton"][nexAction="clone"]:pressed{background-color:{{surface}};border:1px solid {{warning}};color:{{warning}}}
QDialog#PrintDesigner{qproperty-railDraftBg:{{warning.bg}};qproperty-railPublishedBg:{{success.bg}}}
QPushButton#settingHistory,QPushButton#settingHistory *{border:none;background:transparent;padding:0px 0px 0px 10px;color:{{primary}};font-size:11px}
QDialog#ItemEntry QLabel#lblUnitChain{color:{{text.muted}};padding:2px 4px}
QDialog#ItemEntry QLabel#lblUnitChain[nexTone="warn"]{color:{{warning}};background:{{warning.bg}};border-radius:4px;padding:4px 8px}
QDialog#ChangeSellingPriceEntry QLabel#lblOriginBanner{color:{{info}};background:{{info.bg}};border-radius:4px;padding:4px 10px;font-weight:600}
QDialog#ChangeSellingPriceEntry QFrame#frameProfit{background:transparent;border-top:1px solid {{border}}}
QDialog#ChangeSellingPriceEntry QFrame[card="true"],QDialog#cspDetailsPopup QFrame[card="true"]{background:{{surface.alt}};border:1px solid {{border}};border-radius:6px}
QDialog#ChangeSellingPriceEntry QLabel#chipAll,QDialog#ChangeSellingPriceEntry QLabel#chipOwn,QDialog#ChangeSellingPriceEntry QLabel#chipNoPrice,QDialog#ChangeSellingPriceEntry QLabel#chipNew{font-weight:bold;font-size:11px;padding:2px 10px;border-radius:9px}
QDialog#ChangeSellingPriceEntry QLabel#chipAll{color:{{text}};background:{{border}}}
QDialog#ChangeSellingPriceEntry QLabel#chipOwn{color:{{info}};background:{{info.bg}}}
QDialog#ChangeSellingPriceEntry QLabel#chipNoPrice{color:{{warning}};background:{{warning.bg}}}
QDialog#ChangeSellingPriceEntry QLabel#chipNew{color:{{success}};background:{{success.bg}}}
QDialog#SellingPriceFilterDialog QLabel[nexRole="sectionCap"]{color:{{primary}};font-weight:bold;font-size:12px;padding-top:6px}
QDialog#SellingPriceFilterDialog QLabel#lblBranchNote{color:{{text.muted}};font-size:11px}
QDialog#NewPriceLineDialog QLabel#lblPreview{color:{{text}};padding:6px 10px}
QDialog#ChangeCostDialog QPushButton#btnPercent,QDialog#ChangeCostDialog QPushButton#btnRupees{min-width:34px;padding:3px 10px;border:1px solid {{border}};border-radius:4px;background:{{surface}};color:{{text}}}
QDialog#ChangeCostDialog QPushButton#btnPercent:checked,QDialog#ChangeCostDialog QPushButton#btnRupees:checked{background:{{primary}};color:{{on.primary}};border-color:{{primary}}}
QDialog#ChangeCostDialog QLabel#lblChangeNote,QDialog#ChangeCostDialog QLabel#lblCostFoot{color:{{text.muted}};font-size:11px}
QDialog#belowCostDialog QLabel#lblBelowCostTitle{color:{{danger}};font-size:16px;font-weight:bold}
QDialog#QuickRateDialog NexTable#qrGrid{border:1px solid {{border}}}
QDialog#StickerPrintingEntry QLabel#chipPrinter{background:{{info.bg}};color:{{info}};font-weight:600;padding:3px 12px;border-radius:10px}
QDialog#StickerPrintingEntry QLabel#chipPrinter[nexTone="changed"]{background:{{warning.bg}};color:{{warning}}}
QDialog#StickerPrintingEntry QLabel#chipPrinter[nexTone="none"]{background:{{danger.bg}};color:{{danger}}}
QDialog#StickerPrintingEntry QPushButton#btnChangePrinter,QDialog#StickerReprintDialog QPushButton#btnChangePrinter{border:none;background:transparent;color:{{focus}};font-weight:600;padding:2px 4px}
QDialog#StickerPrintingEntry QPushButton#btnChangePrinter:hover,QDialog#StickerReprintDialog QPushButton#btnChangePrinter:hover{text-decoration:underline}
QDialog#StickerPrintingEntry StickerLinesGrid#tblPrintList{qproperty-rowHeight:26;qproperty-groupBg:{{table.header.bg}};qproperty-groupFg:{{text}};qproperty-otherSizeFg:{{warning}};qproperty-otherSizeBg:{{warning.bg}};qproperty-noBarcodeFg:{{danger}};qproperty-noBarcodeBg:{{danger.bg}};qproperty-designItemFg:#6D28D9;qproperty-designOtherFg:{{text.muted}};qproperty-problemFg:{{danger}};qproperty-readOnlyFg:{{text.muted}};qproperty-strongWeight:600}
QDialog#StickerPrintingEntry QLabel#lblSummaryStrip{background:{{warning.bg}};color:{{text}};border:1px solid {{warning}};border-radius:4px;padding:6px 12px;font-weight:600}
QDialog#StickerPrintingEntry QLabel#lblPreviewTitle{background:{{table.header.bg}};color:{{primary}};font-weight:600;padding:4px 8px}
QDialog#StickerPrintingEntry QPdfView#pdfPreview{background:{{surface.alt}};border:none}
QDialog#StickerPrintingEntry QTableWidget#tblDesignRows{border:none;background:{{surface}}}
QDialog#StickerPrintingEntry QTableWidget#tblDesignRows::item{background:{{surface.alt}};border:1px solid {{border}};border-radius:3px;margin:2px}
QDialog#StickerPrintDialog QLabel#lblPrintIcon{background:{{info.bg}};color:{{info}};font-weight:bold;font-size:16px;min-width:32px;max-width:32px;min-height:32px;max-height:32px;border-radius:16px}
QDialog#StickerPrintDialog QLabel#lblPrintText{color:{{text}};font-size:13px}
QDialog#StickerLotPopup QLabel#lblLotTitle{color:{{text.muted}};font-size:12px;font-weight:600}
QDialog#PrintDesigner QLabel#lblLabelSheet{color:{{focus}};font-weight:600}
QDialog#PrintDesigner QLabel#lblLabelSheetNote{color:{{text.muted}}}
QDialog#PrintDesigner QLineEdit#edPageWorkedOut{background:{{surface.alt}};color:{{text}}}
QLabel#canvasSampleBar{background:{{danger}};color:{{on.primary}};font-weight:bold;padding:4px 8px}
QPushButton#btnAssignTestPrint{font-weight:600}
QWidget#costCodeEditor QLabel#costCodeDigit{color:{{text.muted}};font-size:11px}
QWidget#costCodeEditor QLineEdit{font-weight:bold;font-size:14px;padding:2px 0}
QDialog#PurchaseInvoiceEntry QLabel#lblStickerState,QDialog#ShortageReceiptEntry QLabel#lblStickerState{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:{{warning}};background:{{warning.bg}}}
QDialog#PurchaseInvoiceEntry QLabel#lblStickerState[nexTone="notprinted"],QDialog#ShortageReceiptEntry QLabel#lblStickerState[nexTone="notprinted"]{color:{{warning}};background:{{warning.bg}}}
QDialog#PurchaseInvoiceEntry QLabel#lblStickerState[nexTone="part"],QDialog#ShortageReceiptEntry QLabel#lblStickerState[nexTone="part"]{color:{{warning}};background:{{warning.bg}}}
QDialog#PurchaseInvoiceEntry QLabel#lblStickerState[nexTone="printed"],QDialog#ShortageReceiptEntry QLabel#lblStickerState[nexTone="printed"]{color:{{success}};background:{{success.bg}}}
QDialog#StickerPrintingEntry StickerLinesGrid#tblPrintList{qproperty-printedDoneFg:{{success}};qproperty-printedPartFg:{{warning}}}
QDialog#StickerDocPicker QLabel#lblPickSub{color:{{text.muted}};font-size:12px}
AppMessage#appMessage QLabel#msgNote{color:{{warning}};background:{{warning.bg}};border:1px solid {{warning.bg}};border-radius:6px;padding:8px 10px}
AppMessage#appMessage QLabel#msgNote[nexTone="warning"]{color:{{warning}};background:{{warning.bg}}}
QDialog#ChangeSellingPriceEntry QFrame#frameButtons QLabel#lblCloseNote{color:{{text.muted}};font-size:11px;padding-right:6px}
QDialog#ItemEntry QLabel#lblPackLabelHeading,QDialog#ItemEntry QLabel#lblUsedInHeading,QDialog#ItemEntry QLabel#lblBulkHeading{color:{{info}};letter-spacing:0.3px}
QDialog#ItemEntry QLabel#lblInputsHeading{font-weight:600}
QDialog#ItemEntry QLineEdit#txtCostNow,QDialog#ItemEntry QLineEdit#txtNetQty{background:{{surface.alt}};color:{{text}}}
QDialog#ItemEntry QLabel#lblCostWithGst{background:{{info.bg}};color:{{info}};font-size:11px;font-weight:bold;padding:2px 10px;border-radius:9px}
QDialog#ItemEntry QLabel#lblNotAtBill[nexTone="warning"]{background:{{warning.bg}};color:{{warning}};border:1px solid {{warning}};border-radius:4px;padding:6px 12px}
QDialog#ItemEntry QFrame#frmFamily{background:{{success.bg}};border:1px solid {{success}};border-radius:6px}
QDialog#ItemEntry QLabel#lblScrapRate:disabled,QDialog#ItemEntry QLabel#lblScrapOf:disabled{color:{{text.muted}}}
QDialog#StockConversionEntry{background-color:{{primary.softer}}}
QDialog#StockConversionEntry QLabel#lblStatus{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:{{warning}};background:{{warning.bg}}}
QDialog#StockConversionEntry QLabel#lblStatus[nexTone="posted"]{color:{{success}};background:{{success.bg}}}
QDialog#StockConversionEntry QLabel#lblStatus[nexTone="cancelled"]{color:{{danger}};background:{{danger.bg}}}
QDialog#StockConversionEntry QFrame#frameMode QPushButton{background:{{surface}};color:{{text}};border:none;border-radius:5px;padding:6px 28px;min-width:200px;font-weight:600}
QDialog#StockConversionEntry QFrame#frameMode QPushButton:checked{background:{{primary}};color:{{on.primary}}}
QDialog#StockConversionEntry QFrame#frameMode QPushButton:disabled{color:{{text.muted}}}
QDialog#StockConversionEntry QFrame#frameMode QPushButton:checked:disabled{background:{{primary.soft}};color:{{primary}}}
QDialog#StockConversionEntry QFrame#frameMode[nexTone="danger"]{border:1px solid {{danger}}}
QDialog#StockConversionEntry QLabel#lblViewOnly[nexTone="warning"]{background:{{warning.bg}};color:{{warning}};border-radius:4px;padding:4px 10px;font-weight:600}
QDialog#StockConversionEntry QLabel[nexRole="sectionCap"]{color:{{primary}};font-weight:bold;font-size:12px}
QDialog#StockConversionEntry QLabel[nexRole="sectionHint"]{color:{{text.muted}};font-size:11px}
QDialog#StockConversionEntry NexDateEdit[nexTone="danger"],QDialog#StockConversionEntry NexDropdownSingle[nexTone="danger"]{border:1px solid {{danger}};border-radius:4px}
QDialog#StockConversionEntry QLabel#lblLineNote{background:{{warning.bg}};color:{{text}};border:1px solid {{warning}};border-radius:4px;padding:6px 12px}
QDialog#StockConversionEntry QFrame#frameShort[nexTone="danger"]{background:{{danger.bg}};border:1px solid {{danger}};border-radius:4px}
QDialog#StockConversionEntry QFrame#frameShort QLabel#lblShort{color:{{danger}};font-weight:600}
QDialog#StockConversionEntry QPushButton#btnMakeFits{background:{{surface}};color:{{primary}};border:1px solid {{primary}};border-radius:4px;padding:5px 18px;font-weight:600}
QDialog#StockConversionEntry QPushButton#btnMakeFits:disabled{color:{{text.muted}};border-color:{{border}}}
QDialog#StockConversionEntry QLabel#lblExpiryNote[nexTone="warning"]{color:{{warning}};font-size:11px}
QDialog#StockConversionEntry QLabel#lblScrapValueNote{color:{{text}};font-size:11px}
QDialog#StockConversionEntry QLabel#lblCostFormula{color:{{text}};font-size:11px}
QDialog#StockConversionEntry QFrame#frameWhere QLabel{color:{{text}}}
QDialog#StockConversionEntry QFrame#frameWhere QLabel#lblWhereCap{color:{{primary}};font-weight:bold;font-size:12px}
QDialog#StockConversionEntry QFrame#frameWhere QLabel#lblWhereOff[nexTone="warning"]{color:{{warning}};font-weight:600}
QDialog#StockConversionEntry QLabel#lblBreakScrapNote{color:{{text.muted}};font-size:11px}
QDialog#StockConversionEntry QLabel#lblBreakNote[nexTone="warning"]{background:{{warning.bg}};color:{{warning}};border:1px solid {{warning}};border-radius:4px;padding:6px 12px}
QDialog#StockConversionEntry QLabel#lblKeysHint{color:{{text.muted}};font-size:11px}
QDialog#StockConversionEntry QLabel#lblProblems[nexTone="danger"]{color:{{danger}};font-weight:600}
QDialog#StockConversionEntry QPushButton#btnSave{background:{{primary}};color:{{on.primary}};border:1px solid {{primary}};font-weight:bold}
QDialog#StockConversionEntry QPushButton#btnSave:hover{background:{{primary.hover}}}
QDialog#StockConversionEntry QPushButton#btnSave:disabled{background:{{primary.soft}};color:{{text.muted}};border-color:{{primary.soft.border}}}
QDialog#StockConversionEntry QPushButton#btnCancelDoc{color:{{danger}};border:1px solid {{danger}}}
QDialog#StockConversionEntry QPushButton#btnCancelDoc:disabled{color:{{text.muted}};border-color:{{border}}}
QDialog#StockConversionConfirmDialog QLabel#msgDetail{color:{{text.muted}};font-size:10px}
QDialog#PurchaseOrderEntry QLineEdit[nexTone="error"],QDialog#PurchaseOrderEntry QLineEdit[nexTone="error"]:focus{border:2px solid {{danger}};padding:4px 6px}
QDialog#PurchaseOrderEntry QTableWidget QLineEdit[nexTone="error"],QDialog#PurchaseOrderEntry QTableWidget QLineEdit[nexTone="error"]:focus{border:2px solid {{danger}};padding:0px 2px}
QDialog#PurchaseOrderEntry QFrame#frameQuick QToolButton{border:1px solid {{border}};border-radius:6px;padding:2px;background:{{surface}}}
QDialog#PurchaseOrderEntry QFrame#frameQuick QToolButton:hover{background:{{surface.alt}}}
QDialog#PurchaseOrderEntry QFrame#frameQuick QToolButton:disabled{background:{{surface.alt}};border:1px solid {{surface.alt}}}
QDialog#PurchaseOrderEntry QLabel#lblAudit{color:{{text.muted}};font-size:11px;padding:0px}
QDialog#PurchaseOrderEntry QFrame#frameFields QLabel[cap="true"]{color:{{text.muted}};padding-right:2px}
QDialog#PurchaseOrderEntry QFrame#frameFields QLineEdit{padding-top:3px;padding-bottom:3px}
QDialog#PurchaseOrderEntry QWidget#framePills QLabel[nexRole="pill"]{font-size:11px;font-weight:bold;padding:2px 10px;border-radius:10px;background:{{surface}};border:1px solid {{border}};color:{{text}}}
QDialog#PurchaseOrderEntry QWidget#framePills QLabel[nexRole="pill"][nexTone="neutral"]{background:{{surface.alt}}}
QDialog#PurchaseOrderEntry QWidget#framePills QLabel[nexRole="pill"][nexTone="teal"]{background:{{success.bg}};color:{{success}};border:none;padding:3px 10px}
QDialog#PurchaseOrderEntry QWidget#framePills QLabel[nexRole="pill"][nexTone="warning"]{background:{{warning.bg}};color:{{warning}};border:none;padding:3px 10px}
QDialog#PurchaseOrderEntry QWidget#framePills QLabel[nexRole="pill"][nexTone="danger"]{background:{{danger.bg}};color:{{danger}};border:none;padding:3px 10px}
QDialog#PurchaseOrderEntry QWidget#framePills QLabel[nexRole="pill"][nexTone="info"]{background:{{info.bg}};color:{{info}};border:none;padding:3px 10px}
QDialog#PurchaseOrderEntry QWidget#framePills QLabel#lblPendingPos:hover{color:{{primary}};text-decoration:underline}
QDialog#PurchaseOrderEntry NexTable#tblLines QHeaderView::section:horizontal{padding-top:1px;padding-bottom:1px}
QDialog#PurchaseOrderEntry NexTable#tblLines{qproperty-rowHeight:24}
QDialog#PurchaseOrderEntry QLabel#lblItemContext{background:{{surface.alt}};color:{{text}};font-size:12px;padding:3px 12px;border-radius:4px}
QDialog#PurchaseOrderEntry QLabel#lblItemContext[nexTone="empty"]{color:{{text.muted}}}
QDialog#PurchaseOrderEntry QLabel#lblChargesGst{background:{{surface.alt}};color:{{text.muted}};font-size:11px;padding:3px 10px;border:1px solid {{border}};border-radius:4px}
QDialog#PurchaseOrderEntry QFrame#frameTotals QLabel{background-color:transparent}
QDialog#PurchaseOrderEntry QFrame#frameTotals QLabel[nexRole="totalCap"]{color:{{text.muted}};font-size:11px}
QDialog#PurchaseOrderEntry QFrame#frameTotals QLabel#lblPoTotalCap{font-weight:bold;letter-spacing:1px}
QDialog#PurchaseOrderEntry QFrame#frameTotals QLabel[nexRole="netValue"]{color:{{text}};font-size:20px;font-weight:bold}
QDialog#PurchaseOrderEntry QFrame#frameTotals QLabel[nexRole="totalValue"]{color:{{text}}}
QDialog#PurchaseOrderEntry QFrame#frameTotals QLabel[nexRole="totalValue"][nexTone="muted"]{color:{{text.muted}}}
QDialog#PurchaseOrderEntry QFrame#frameTotals QLabel[nexRole="itcPill"]{font-size:11px;font-weight:bold;padding:2px 8px;border-radius:9px}
QDialog#PurchaseOrderEntry QFrame#frameTotals QLabel[nexRole="itcPill"][nexTone="good"]{background:{{success.bg}};color:{{success}}}
QDialog#PurchaseOrderEntry QFrame#frameTotals QLabel[nexRole="itcPill"][nexTone="warn"]{background:{{warning.bg}};color:{{warning}}}
QDialog#PurchaseOrderEntry QFrame#frameTotals QLabel[nexRole="itcPill"][nexTone="muted"]{background:{{surface}};color:{{text.muted}};border:1px solid {{border}}}
QDialog#poFindPickDialog QListWidget#lstFoundOrders{font-family:monospace}
QDialog#PurchaseOrderPendingDialog QLabel#lblSubtitle{color:{{text.muted}};font-size:12px;padding-bottom:6px}
QDialog#PurchaseOrderPendingDialog QLabel[nexRole="sectionCap"]{color:{{primary}};font-weight:bold;font-size:11px;letter-spacing:0.5px}
QDialog#PurchaseOrderPendingDialog QLabel#lblOrdersSummary,QDialog#PurchaseOrderPendingDialog QLabel#lblLinesSummary{color:{{text.muted}};font-size:11px}
QDialog#PurchaseOrderPendingDialog QLabel#lblLinesNote{color:{{text.muted}};font-size:11px;padding-top:2px}
QDialog#PurchaseOrderPendingDialog QFrame#frameFooter{border:none;border-top:1px solid {{border}}}
QDialog#PurchaseOrderPendingDialog QLabel#lblFooterHint{color:{{text.muted}};font-size:11px}
QDialog#PurchaseOrderPendingDialog NexTable{qproperty-rowHeight:24}
QDialog#PurchaseSourceDialog QLabel[nexRole="sectionCap"]{color:{{primary}};font-weight:bold;font-size:11px;letter-spacing:0.5px}
QDialog#PurchaseSourceDialog QLabel[nexRole="dlgMuted"]{color:{{text.muted}};font-size:11px}
QDialog#PurchaseSourceDialog QLabel#lblTicked{color:{{text}};font-size:13px;font-weight:bold}
QDialog#PurchaseSourceDialog QFrame#frameFooter{border:none;border-top:1px solid {{border}}}
QDialog#PurchaseSourceDialog NexTable{qproperty-rowHeight:24}
QDialog#PurchaseSourceDialog NexTable#tblSourceDocuments::indicator{width:13px;height:13px;border:1px solid {{text.muted}};border-radius:2px;background:{{surface}}}
QDialog#PurchaseSourceDialog NexTable#tblSourceDocuments::indicator:checked{background:{{primary}};border-color:{{on.primary}};image:url(:/resources/assets/icons/check_white.svg)}
QDialog#PurchaseItemHistoryDialog QLabel#lblHistorySubtitle{color:{{text.muted}};font-size:12px;padding-bottom:4px}
QDialog#PurchaseItemHistoryDialog QLabel[nexRole="sectionCap"]{color:{{primary}};font-weight:bold;font-size:11px;letter-spacing:0.5px;padding-top:6px}
QDialog#PurchaseItemHistoryDialog QLabel#lblRatesSub,QDialog#PurchaseItemHistoryDialog QLabel#lblBillsSub{color:{{text.muted}};font-size:11px;padding-top:6px}
QDialog#PurchaseItemHistoryDialog QPushButton#btnTakeLine,QDialog#PurchaseItemHistoryDialog QPushButton#btnOpenBill,QDialog#PurchaseItemHistoryDialog QPushButton#btnHistoryClose{min-height:28px;padding:2px 14px}
QDialog#PurchaseOrderEntry QFrame#frameFields QLineEdit[nexTone="error"]{padding-top:2px;padding-bottom:2px}
QDialog#PurchaseItemHistoryDialog QPushButton#btnTakeLine,QDialog#PurchaseItemHistoryDialog QPushButton#btnOpenBill,QDialog#PurchaseItemHistoryDialog QPushButton#btnHistoryClose{min-height:22px}
QDialog#ItemEntry QLabel#lblStickerExpiryScrapHeading{color:{{info}};letter-spacing:0.3px}
QDialog#ItemEntry QLabel#lblStickerDesign:disabled,QDialog#ItemEntry QLabel#lblExpiryDays:disabled,QDialog#ItemEntry QLabel#lblIntimateBeforeDays:disabled{color:{{text.muted}}}
QDialog#PurchaseOrderEntry QFrame#frameFields QLineEdit{padding-top:5px;padding-bottom:5px}
QDialog#PurchaseOrderEntry QFrame#frameFields QLineEdit[nexTone="error"]{padding-top:4px;padding-bottom:4px}
QDialog#PendingGrnsEntry QPushButton#btnTabLines,QDialog#PendingGrnsEntry QPushButton#btnTabItems{border:none;border-bottom:2px solid transparent;background:transparent;padding:6px 14px;font-weight:bold;color:{{text.muted}}}
QDialog#PendingGrnsEntry QPushButton#btnTabLines:checked,QDialog#PendingGrnsEntry QPushButton#btnTabItems:checked{color:{{primary}};border-bottom:2px solid {{primary}}}
QDialog#PendingGrnsEntry QFrame#frameFilters QLabel{color:{{text.muted}};font-size:12px;background:transparent}
QDialog#PendingGrnsEntry QFrame#frameFilters QCheckBox{color:{{text}}}
QDialog#PendingGrnsEntry NexTable#tblLinesTotals{background:{{surface.alt}};alternate-background-color:{{warning.bg}};font-weight:bold;border-top:none;gridline-color:{{border}}}
QDialog#PendingGrnsEntry QFrame#frameButtons QPushButton:disabled{color:{{text.muted}}}
QDialog#GrnPendingBooksDialog QLabel#lblBooksTitle{color:{{primary}};font-weight:bold;font-size:13px;padding-bottom:8px;border-bottom:1px solid {{border}}}
QDialog#PurchaseGrnLinePicker{background-color:{{surface}};border:1px solid {{border}}}
QDialog#PurchaseGrnLinePicker QLineEdit#txtGrnLineFind{border:1px solid {{primary}};border-radius:4px;padding:3px 6px}
QDialog#ToPackEntry{background-color:{{primary.softer}}}
QDialog#ToPackEntry QPushButton#btnTabToPack{background:{{surface.alt}};color:{{text.muted}};border:1px solid {{border}};border-bottom:none;border-top-left-radius:6px;border-top-right-radius:6px;padding:7px 20px}
QDialog#ToPackEntry QPushButton#btnTabToPack:checked{background:{{surface}};color:{{text}};font-weight:600}
QDialog#ToPackEntry QFrame#frameFilters QCheckBox{color:{{text}}}
QDialog#ToPackEntry QLineEdit#txtBranch{background:{{surface.alt}};color:{{text}}}
QDialog#ToPackEntry QLabel#lblStrip{background:{{warning.bg}};color:{{text}};border:1px solid {{warning}};border-radius:4px;padding:6px 12px}
QDialog#StockConversionEntry QLabel#lblStickerState{font-size:11px;font-weight:bold;padding:3px 12px;border-radius:10px;color:{{warning}};background:{{warning.bg}}}
QDialog#StockConversionEntry QLabel#lblStickerState[nexTone="notprinted"],QDialog#StockConversionEntry QLabel#lblStickerState[nexTone="part"]{color:{{warning}};background:{{warning.bg}}}
QDialog#StockConversionEntry QLabel#lblStickerState[nexTone="printed"]{color:{{success}};background:{{success.bg}}}
QDialog#MasterImportDialog QPushButton[nexRole="importTile"]{background-color:{{surface}};border:1px solid {{border}};border-radius:6px;padding:0px}
QDialog#MasterImportDialog QPushButton[nexRole="importTile"]:hover{border-color:{{primary.soft.border}}}
QDialog#MasterImportDialog QPushButton[nexRole="importTile"]:checked{background-color:{{surface}};border:2px solid {{primary}}}
QDialog#MasterImportDialog QLineEdit[nexTone="warning"]{color:{{warning}};background-color:{{warning.bg}};border-color:{{warning}}}
QLabel[nexRole="badgePill"][nexBadge="info"]{background:{{info.bg}};color:{{info}};border-radius:7px;padding:1px 8px;font-weight:600;font-size:10px}
QLabel[nexRole="badgeText"][nexBadge="info"]{color:{{info}};font-weight:600}
QLabel[nexRole="badgeHead"][nexBadge="info"]{background:{{info.bg}};color:{{info}};border-radius:6px;padding:6px 10px;font-weight:600}
QDialog#AskNexerpEntry{background:{{surface}}}
QDialog#AskNexerpEntry QFrame#frmLeft{background:{{surface}};border:none;border-right:1px solid {{border}}}
QDialog#AskNexerpEntry QPushButton#btnNew{background:{{surface}};color:{{text}};border:1px solid {{border}};border-radius:4px;padding:7px 12px;font-weight:600}
QDialog#AskNexerpEntry QPushButton#btnNew:hover{background:{{primary.softer}};border-color:{{primary.soft.border}}}
QDialog#AskNexerpEntry QPushButton#btnNew:focus{border-color:{{primary}}}
QDialog#AskNexerpEntry QLabel#lblRecentCap,QDialog#AskNexerpEntry QLabel#lblSavedCap{color:{{primary}};font-size:11px;font-weight:700}
QDialog#AskNexerpEntry QLabel#lblRecentHint,QDialog#AskNexerpEntry QLabel#lblSavedHint{color:{{text.muted}};font-size:10px;font-family:'DejaVu Sans Mono', monospace}
QDialog#AskNexerpEntry QLabel#lblSavedNote{font-size:11px}
QDialog#AskNexerpEntry QListWidget#lstRecent,QDialog#AskNexerpEntry QListWidget#lstSaved{background:transparent;border:none;outline:0;color:{{text}};selection-color:{{text}};selection-background-color:{{primary.softer}}}
QDialog#AskNexerpEntry QListWidget#lstRecent::item,QDialog#AskNexerpEntry QListWidget#lstSaved::item{border:none;border-left:3px solid transparent;border-radius:4px}
QDialog#AskNexerpEntry QListWidget#lstRecent::item:hover,QDialog#AskNexerpEntry QListWidget#lstSaved::item:hover{background:{{surface.alt}}}
QDialog#AskNexerpEntry QListWidget#lstRecent::item:selected,QDialog#AskNexerpEntry QListWidget#lstSaved::item:selected{background:{{primary.softer}};border-left:3px solid {{primary}}}
QDialog#AskNexerpEntry QListWidget#lstRecent:disabled,QDialog#AskNexerpEntry QListWidget#lstSaved:disabled{color:{{text.muted}}}
QDialog#AskNexerpEntry QFrame#frmAsk{background:{{surface}};border:2px solid {{primary}};border-radius:8px}
QDialog#AskNexerpEntry QFrame#frmAsk:disabled{border-color:{{border}};background:{{surface.alt}}}
QDialog#AskNexerpEntry QLineEdit#txtAsk{background:transparent;border:none;padding:6px 8px;font-size:15px;color:{{text}}}
QDialog#AskNexerpEntry QLineEdit#txtAsk:disabled,QDialog#AskNexerpEntry QLineEdit#txtAsk[readOnly="true"]{color:{{text.muted}}}
QDialog#AskNexerpEntry QToolButton#btnMic{background:{{surface.alt}};border:1px solid {{border}};border-radius:17px;min-width:34px;max-width:34px;min-height:34px;max-height:34px;qproperty-iconSize:18px 18px}
QDialog#AskNexerpEntry QToolButton#btnMic:hover{background:{{primary.soft}};border-color:{{primary.soft.border}}}
QDialog#AskNexerpEntry QToolButton#btnMic:disabled{background:{{surface}}}
QDialog#AskNexerpEntry QPushButton#btnAsk{min-width:104px;padding:7px 16px}
QDialog#AskNexerpEntry QProgressBar#pbBusy{background:{{surface.alt}};border:none;border-radius:2px;max-height:5px;min-height:5px}
QDialog#AskNexerpEntry QProgressBar#pbBusy::chunk{background:{{primary}};border-radius:2px}
QDialog#AskNexerpEntry QLabel#lblReasonLine{color:{{text}}}
QDialog#AskNexerpEntry QLabel#lblReasonTodo{color:{{success}};font-weight:600}
QDialog#AskNexerpEntry QPushButton[nexRole="tryChip"]{background:{{surface}};color:{{text}};border:1px solid {{border}};border-radius:12px;padding:3px 11px;font-size:11px}
QDialog#AskNexerpEntry QPushButton[nexRole="tryChip"]:hover{background:{{primary.softer}};border-color:{{primary.soft.border}};color:{{primary}}}
QDialog#AskNexerpEntry QPushButton[nexRole="tryChip"]:disabled{color:{{text.muted}};background:{{surface.alt}}}
QDialog#AskNexerpEntry QFrame#frmAnswer{background:{{surface}};border:1px solid {{border}};border-radius:8px}
QDialog#AskNexerpEntry QLabel#lblAnsTitle{font-size:16px;font-weight:700;color:{{text}}}
QDialog#AskNexerpEntry QLabel#capCounts{color:{{text}}}
QDialog#AskNexerpEntry QLabel#lblEmpty{color:{{text.muted}};font-size:13px}
QDialog#AskNexerpEntry QLabel#lblChartCap{color:{{text}};font-size:11px}
QDialog#AskNexerpEntry QLabel#lblTruncated{padding:2px 0px}
QDialog#AskNexerpEntry QLabel#lblReply{padding:10px 12px;font-weight:500}
QDialog#AskNexerpEntry NexMiniChart#chart{background:transparent;qproperty-accentColor:{{primary}};qproperty-mutedColor:{{border}};qproperty-textColor:{{text.muted}}}
QDialog#AskNexerpEntry QPushButton#btnShowQuery,QDialog#AskNexerpEntry QPushButton#btnWhatAi{background:transparent;border:none;color:{{primary}};font-weight:600;padding:2px 0px;text-align:left}
QDialog#AskNexerpEntry QPushButton#btnWhatAi{text-decoration:underline}
QDialog#AskNexerpEntry QPushButton#btnShowQuery:hover,QDialog#AskNexerpEntry QPushButton#btnWhatAi:hover{color:{{primary.hover}}}
QDialog#AskNexerpEntry QPushButton#btnShowQuery:disabled,QDialog#AskNexerpEntry QPushButton#btnWhatAi:disabled{color:{{text.muted}}}
QDialog#AskNexerpEntry QPlainTextEdit#txtQuery{background:{{surface.alt}};color:{{text}};border:1px solid {{border}};border-radius:4px;font-family:'DejaVu Sans Mono', monospace;font-size:11px}
QDialog#AskNexerpEntry QLineEdit#txtFollow{padding:6px 8px}
QDialog#AskNexerpEntry QPushButton#btnFollow{min-width:96px}
QDialog#AskNexerpEntry QLabel#lblPrivacy{font-size:11px}
QDialog#AskSaveDialog{background:{{surface}}}
QDialog#AskSaveDialog QLineEdit#txtName{padding:6px 8px;border:1px solid {{border}};border-radius:4px}
QDialog#AskSaveDialog QLineEdit#txtName:focus{border-color:{{primary}}}
QDialog#AskSaveDialog QFrame#frmTaken{background:{{warning.bg}};border:1px solid {{warning}};border-radius:6px}
QDialog#AskSaveDialog QFrame#frmTaken QLabel#lblTaken{background:transparent;padding:4px 6px}
QDialog#AskSaveDialog QPushButton#btnSameName{background:{{surface}};color:{{primary}};border:1px solid {{primary}};border-radius:4px;padding:5px 12px}
QDialog#AskCatalogueDialog{background:{{surface}}}
QDialog#AskCatalogueDialog QTreeWidget#treeViews{border:1px solid {{border}};border-radius:4px}
QDialog#AskCatalogueDialog QTreeWidget#treeViews::item{padding:3px 2px}
MenuWindow{qproperty-workspaceColor:{{surface.alt}}}
MenuWindow[nexBase="DARK"]{qproperty-menuIconTint:{{menu.fg}}}
MenuWindow[nexBase="DARK"] QToolBar{background-color:qlineargradient(x1: 0, y1: 0, x2: 1, y2: 0, stop: 0 {{menu.bg}}, stop: 1 {{primary}});border:none;border-bottom:1px solid {{menu.bg}}}
MenuWindow[nexBase="DARK"] QLabel#lblLogoBox{background-color:{{menu.fg}};color:{{menu.bg}}}
MenuWindow[nexBase="DARK"] QFrame#moduleKeyBox:hover{background-color:rgba(255, 255, 255, 26)}
MenuWindow[nexBase="DARK"] QFrame#moduleKeyBox[nexTone="open"]{background-color:rgba(255, 255, 255, 51)}
MenuWindow[nexBase="DARK"] QFrame#moduleKeyBox QToolButton[class="menuButton"],MenuWindow[nexBase="DARK"] QFrame#moduleKeyBox QToolButton[class="menuButton"]:hover,MenuWindow[nexBase="DARK"] QFrame#moduleKeyBox QToolButton[class="menuButton"]:pressed{color:{{menu.fg}}}
MenuWindow[nexBase="DARK"] QLabel#moduleKeyHint{color:{{primary.soft.border}}}
MenuWindow[nexBase="DARK"] QFrame#footerFrame{background:{{menu.bg}};border-top:1px solid {{menu.bg}}}
MenuWindow[nexBase="DARK"] QLabel[class="footerText"]{color:{{primary.soft.border}}}
MenuWindow[nexBase="DARK"] QLabel[class="footerValue"],MenuWindow[nexBase="DARK"] QLabel#footerStatus{color:{{menu.fg}}}
MenuWindow[nexBase="DARK"] QLabel[class="footerSeparator"]{color:{{text.muted}}}
QDialog#PriceListEntry{background-color:{{surface}}}
QDialog#PriceListEntry QFrame#plTitleBar,QDialog#PriceListEntry QFrame#plFoot{background:transparent;border:none}
QDialog#PriceListEntry QFrame#plFoot{border-top:1px solid {{border}}}
QDialog#PriceListEntry QLabel[nexRole="plTitle"]{color:{{text}};font-size:19px;font-weight:800}
QDialog#PriceListEntry QLabel[nexRole="plPill"]{background:{{surface.alt}};color:{{text.muted}};font-size:11px;border-radius:9px;padding:2px 10px}
QDialog#PriceListEntry QLabel[nexRole="plPill"][nexTone="info"]{background:{{info.bg}};color:{{info}};font-weight:600}
QDialog#PriceListEntry QLabel[nexRole="plPill"][nexTone="warning"]{background:{{warning.bg}};color:{{warning}};font-weight:700;font-size:10px}
QDialog#PriceListEntry QFrame#plTabStrip{background:transparent;border:none;border-bottom:1px solid {{border}}}
QDialog#PriceListEntry QTabBar#plTabs{background:transparent}
QDialog#PriceListEntry QTabBar#plTabs::tab{background:transparent;color:{{text.muted}};border:none;border-bottom:2px solid transparent;padding:5px 12px 6px 12px;margin-right:6px;font-size:13px;font-weight:600}
QDialog#PriceListEntry QTabBar#plTabs::tab:hover{color:{{text}}}
QDialog#PriceListEntry QTabBar#plTabs::tab:selected{color:{{primary}};border-bottom:2px solid {{primary}}}
QDialog#PriceListEntry QLabel#plTabKey{color:{{text.muted}};font-size:10px;font-weight:normal;background:transparent}
QDialog#PriceListEntry QFrame#plStrip,QDialog#PriceListEntry QFrame#sentStrip{background:{{surface.alt}};border:1px solid {{border}};border-radius:6px}
QDialog#PriceListEntry QFrame#plStrip QLabel,QDialog#PriceListEntry QFrame#sentStrip QLabel{background:transparent}
QDialog#PriceListEntry QLabel[nexRole="plFieldLabel"]{color:{{text.muted}};font-size:12px}
QDialog#PriceListEntry QPushButton[nexRole="plSeg"]{background:{{surface}};color:{{text}};border:1px solid {{border}};border-radius:0px;padding:4px 12px;font-size:12px;font-weight:600;min-height:0px;margin:0px}
QDialog#PriceListEntry QPushButton[nexRole="plSeg"][plEdge="first"]{border-top-left-radius:4px;border-bottom-left-radius:4px}
QDialog#PriceListEntry QPushButton[nexRole="plSeg"][plEdge="last"]{border-top-right-radius:4px;border-bottom-right-radius:4px}
QDialog#PriceListEntry QPushButton[nexRole="plSeg"]:hover{background:{{primary.softer}}}
QDialog#PriceListEntry QPushButton[nexRole="plSeg"]:checked{background:{{primary}};color:{{on.primary}};border-color:{{primary}}}
QDialog#PriceListEntry QPushButton[nexRole="plTemplateField"]{background:{{surface}};color:{{text}};text-align:left;border:1px solid {{border}};border-radius:3px;padding:3px 8px;font-size:12px;font-weight:normal;min-height:0px}
QDialog#PriceListEntry QPushButton[nexRole="plTemplateField"]:hover{border-color:{{primary.soft.border}}}
QDialog#PriceListEntry QPushButton[nexRole="plTemplateField"]:focus{border-color:{{focus}}}
QDialog#PriceListEntry QPushButton#btnShow[plStale="true"]{border:2px solid {{warning}}}
QDialog#PriceListEntry QFrame[nexRole="plChip"]{background:{{surface}};border:1px solid {{border}};border-radius:11px}
QDialog#PriceListEntry QFrame[nexRole="plChip"][nexTone="info"]{background:{{info.bg}};border-color:{{info.bg}}}
QDialog#PriceListEntry QFrame[nexRole="plChip"][nexTone="teal"]{background:{{success.bg}};border-color:{{success.bg}}}
QDialog#PriceListEntry QFrame[nexRole="plChip"] QLabel{background:transparent}
QDialog#PriceListEntry QLabel[nexRole="plChipCap"]{color:{{text.muted}};font-size:11px}
QDialog#PriceListEntry QLabel[nexRole="plChipVal"]{color:{{text}};font-size:11px;font-weight:600}
QDialog#PriceListEntry QFrame[nexRole="plChip"][nexTone="info"] QLabel[nexRole="plChipVal"]{color:{{info}}}
QDialog#PriceListEntry QFrame[nexRole="plChip"][nexTone="teal"] QLabel[nexRole="plChipVal"]{color:{{success}}}
QDialog#PriceListEntry QToolButton[nexRole="plChipClear"]{background:transparent;border:none;color:{{text.muted}};font-size:12px;padding:0px 4px}
QDialog#PriceListEntry QToolButton[nexRole="plChipClear"]:hover{color:{{danger}}}
QDialog#PriceListEntry QFrame[nexRole="plTile"]{background:{{surface}};border:1px solid {{border}};border-left:3px solid {{text.muted}};border-radius:4px}
QDialog#PriceListEntry QFrame[nexRole="plTile"][nexTone="primary"]{border-left-color:{{primary}}}
QDialog#PriceListEntry QFrame[nexRole="plTile"][nexTone="info"]{border-left-color:{{info}}}
QDialog#PriceListEntry QFrame[nexRole="plTile"][nexTone="warning"]{border-left-color:{{warning}}}
QDialog#PriceListEntry QFrame[nexRole="plTile"][nexTone="danger"]{border-left-color:{{danger}}}
QDialog#PriceListEntry QFrame[nexRole="plTile"][nexTone="success"]{border-left-color:{{success}}}
QDialog#PriceListEntry QFrame[nexRole="plTile"]:hover{background:{{surface.alt}}}
QDialog#PriceListEntry QFrame[nexRole="plTile"][plActive="true"]{background:{{primary.softer}};border-top-color:{{primary.soft.border}};border-right-color:{{primary.soft.border}};border-bottom-color:{{primary.soft.border}}}
QDialog#PriceListEntry QFrame[nexRole="plTile"] QLabel{background:transparent;border:none}
QDialog#PriceListEntry QLabel[nexRole="plTileCap"]{color:{{text.muted}};font-size:10px;font-weight:700}
QDialog#PriceListEntry QLabel[nexRole="plTileVal"]{color:{{text}};font-size:14px;font-weight:800}
QDialog#PriceListEntry QLabel[nexRole="plTileVal"][nexTone="primary"]{color:{{primary}}}
QDialog#PriceListEntry QLabel[nexRole="plTileVal"][nexTone="warning"]{color:{{warning}}}
QDialog#PriceListEntry QLabel[nexRole="plTileVal"][nexTone="danger"]{color:{{danger}}}
QDialog#PriceListEntry QLabel[nexRole="plTileVal"][nexTone="info"]{color:{{info}}}
QDialog#PriceListEntry QFrame[nexRole="plSectionHead"]{background:transparent;border:none}
QDialog#PriceListEntry QLabel[nexRole="plSectionTitle"]{color:{{primary}};font-size:11px;font-weight:800;background:transparent}
QDialog#PriceListEntry QLineEdit#plFind{border:1px solid {{border}};border-radius:3px;padding:2px 6px;background:{{surface}};color:{{text}};font-size:12px}
QDialog#PriceListEntry QFrame[nexRole="plGridCard"]{background:{{surface}};border:1px solid {{border}};border-radius:3px}
QDialog#PriceListEntry QLabel[nexRole="plCount"]{color:{{info}};font-size:11px;padding:2px 8px;background:{{surface.alt}};border-top:1px solid {{border}}}
QDialog#PriceListEntry QSplitter#plSplit::handle:vertical{background:transparent;margin:3px 0px}
QDialog#PriceListEntry QSplitter#plSplit::handle:vertical:hover{background:{{primary.soft.border}}}
QDialog#PriceListEntry PriceListBands{background:transparent;qproperty-bandBg:{{surface.alt}};qproperty-bandFg:{{text}};qproperty-custBg:{{info.bg}};qproperty-custFg:{{info}};qproperty-staffBg:{{danger.bg}};qproperty-staffFg:{{danger}};qproperty-costBg:{{warning.bg}};qproperty-costFg:{{warning}};qproperty-bandBorder:{{border}};qproperty-bandHeight:18;qproperty-bandFontPx:10;qproperty-bandWeight:700}
QDialog#PriceListEntry PriceListGrid,QDialog#PriceListTemplates PriceListGrid,QDialog#PriceListWhatsApp PriceListGrid{qproperty-pillAmberBg:{{warning.bg}};qproperty-pillAmberFg:{{warning}};qproperty-pillTealBg:{{success.bg}};qproperty-pillTealFg:{{success}};qproperty-pillInfoBg:{{info.bg}};qproperty-pillInfoFg:{{info}};qproperty-pillStarBg:transparent;qproperty-pillStarFg:{{info}};qproperty-pillMutedBg:{{surface.alt}};qproperty-pillMutedFg:{{text.muted}};qproperty-pillDangerBg:{{danger.bg}};qproperty-pillDangerFg:{{danger}};qproperty-pillCreditBg:{{success.bg}};qproperty-pillCreditFg:{{success}};qproperty-groupRowBg:{{primary.softer}};qproperty-groupRowFg:{{primary}};qproperty-groupCountFg:{{text.muted}};qproperty-negativeBg:{{danger.bg}};qproperty-markUp:{{danger}};qproperty-markDown:{{success}};qproperty-markAhead:{{info}};qproperty-markSize:7;qproperty-nameWeight:600}
QDialog#PriceListEntry PriceListGrid#plGrid QHeaderView::section:horizontal{font-size:11px;padding:4px 7px}
QDialog#PriceListEntry QFrame[nexRole="plPane"]{background:{{surface.alt}};border:1px solid {{border}};border-radius:6px}
QDialog#PriceListEntry QFrame[nexRole="plPane"] QLabel{background:transparent}
QDialog#PriceListEntry QLabel[nexRole="plPaneHead"]{color:{{primary}};font-size:11px;font-weight:800}
QDialog#PriceListEntry QFrame[nexRole="plPaneBar"]{background:transparent;border:none}
QDialog#PriceListEntry QToolButton[nexRole="plPaneFold"]{background:transparent;border:none;color:{{primary}};font-size:12px;font-weight:800;padding:0px 2px}
QDialog#PriceListEntry QToolButton[nexRole="plPaneFold"]:hover{color:{{primary.hover}}}
QDialog#PriceListEntry QFrame[nexRole="plPaneBar"]:hover{background:{{primary.softer}};border-radius:3px}
QDialog#PriceListEntry QLabel[nexRole="plKey"]{color:{{text.muted}};font-size:10px;background:transparent}
QDialog#PriceListEntry QLabel[nexRole="plPaneCap"]{color:{{text.muted}};font-size:10px;font-weight:700}
QDialog#PriceListEntry QFrame[nexRole="plStockBox"]{background:{{danger.bg}};border:1px solid {{danger.bg}};border-radius:4px}
QDialog#PriceListEntry QFrame[nexRole="plStockBox"] QLabel[nexRole="plPaneCap"]{color:{{danger}}}
QDialog#PriceListTemplates PriceListGrid,QDialog#PriceListWhatsApp PriceListGrid{qproperty-emptyAreaColor:{{surface}}}
QDialog#PriceListEntry QFrame[nexRole="plPane"] PriceListGrid{background-color:transparent;qproperty-rowLine:transparent;qproperty-rowHeight:20;qproperty-emptyAreaColor:transparent}
QDialog#PriceListEntry QFrame[nexRole="plPane"] PriceListGrid QHeaderView{background-color:transparent}
QDialog#PriceListEntry QFrame[nexRole="plPane"] PriceListGrid QHeaderView::section:horizontal{background-color:transparent;color:{{text.muted}};font-weight:600;border:none}
QDialog#PriceListEntry QLabel[nexRole="plPaperCap"]{color:{{text.muted}};font-size:11px;font-weight:600}
QDialog#PriceListEntry QLabel[nexRole="plPaperLine"]{background:{{surface}};color:{{text}};border:1px solid {{border}};border-radius:3px;padding:4px 8px;font-size:10px}
QDialog#PriceListEntry QPushButton[nexRole="plWhatsApp"]{background:{{surface}};color:{{success}};border:1px solid {{success}};border-radius:4px;padding:4px 14px;font-weight:600}
QDialog#PriceListEntry QPushButton[nexRole="plWhatsApp"]:hover{background:{{success.bg}}}
QDialog#PriceListEntry QPushButton[nexRole="plWhatsApp"]:disabled{background:{{surface.alt}};color:{{text.muted}};border-color:{{border}}}
QDialog#PriceListMore{background-color:{{surface}};font-size:13px}
QDialog#PriceListMore QFrame#moreHeadRow{background:transparent;border:none;border-bottom:1px solid {{border}}}
QDialog#PriceListMore QLabel#moreHead{color:{{primary}};font-size:14px;font-weight:800}
QDialog#PriceListMore QLabel#moreWhat{color:{{text.muted}};font-size:11px}
QDialog#PriceListMore QLabel[nexRole="moreCap"]{color:{{text}};font-size:12px}
QDialog#PriceListMore QLabel[nexRole="moreSection"]{color:{{text.muted}};font-size:10px;font-weight:800;border-top:1px solid {{border}};padding-top:8px}
QDialog#PriceListMore QFrame#moreFoot{background:transparent;border:none;border-top:1px solid {{border}}}
QDialog#PriceListTemplates{background-color:{{surface}}}
QDialog#PriceListTemplates QFrame#tplCard{background:{{surface}};border:1px solid {{border}};border-radius:4px}
QDialog#PriceListTemplateSave{background-color:{{surface}};font-size:13px}
QDialog#PriceListTemplateSave QFrame#saveHeadRow{background:transparent;border:none}
QDialog#PriceListTemplateSave QLabel#saveHead{color:{{primary}};font-size:15px;font-weight:800}
QDialog#PriceListTemplateSave QLabel[nexRole="moreCap"]{color:{{text.muted}};font-size:12px}
QDialog#PriceListTemplateSave QLabel[nexRole="plKeep"]{background:{{surface.alt}};color:{{text}};border-radius:9px;padding:2px 9px;font-size:11px}
QDialog#PriceListTemplateSave QFrame#saveFoot{background:transparent;border:none;border-top:1px solid {{border}}}
QDialog#PriceListWhatsApp{background-color:{{surface}};font-size:13px}
QDialog#PriceListWhatsApp QFrame#waHeadRow{background:transparent;border:none;border-bottom:1px solid {{border}}}
QDialog#PriceListWhatsApp QLabel#waHead{color:{{success}};font-size:15px;font-weight:800}
QDialog#PriceListWhatsApp QLabel#waWhat{color:{{text.muted}};font-size:11px}
QDialog#PriceListWhatsApp QLabel[nexRole="plPill"]{border-radius:9px;padding:2px 10px;font-size:10px;font-weight:700}
QDialog#PriceListWhatsApp QLabel[nexRole="plPill"][nexTone="success"]{background:{{success.bg}};color:{{success}}}
QDialog#PriceListWhatsApp QLabel[nexRole="plPill"][nexTone="warning"]{background:{{warning.bg}};color:{{warning}}}
QDialog#PriceListWhatsApp QLabel[nexRole="plPill"][nexTone="danger"]{background:{{danger.bg}};color:{{danger}}}
QDialog#PriceListWhatsApp QLabel[nexRole="moreCap"]{color:{{text.muted}};font-size:12px}
QDialog#PriceListWhatsApp QLabel[nexRole="moreSection"]{color:{{text.muted}};font-size:10px;font-weight:800}
QDialog#PriceListWhatsApp QFrame#waCard{background:{{surface}};border:1px solid {{border}};border-radius:3px}
QDialog#PriceListWhatsApp QPushButton[nexRole="plLang"]{background:{{surface.alt}};color:{{text.muted}};border:none;border-radius:9px;padding:1px 9px;font-size:10px;font-weight:700;min-height:0px}
QDialog#PriceListWhatsApp QPushButton[nexRole="plLang"]:checked{background:{{primary.softer}};color:{{primary}}}
QDialog#PriceListWhatsApp QPlainTextEdit#txtChat{border:1px solid {{border}};border-radius:4px;padding:4px;background:{{surface}};color:{{text}};font-size:12px}
QDialog#PriceListWhatsApp QPlainTextEdit#txtChat:focus{border-color:{{focus}}}
QDialog#PriceListWhatsApp QLabel#waPdfName{color:{{text}};font-size:12px}
QDialog#PriceListWhatsApp QLabel#waProgress{color:{{text.muted}};font-size:11px}
QDialog#PriceListWhatsApp QFrame#waFoot{background:transparent;border:none;border-top:1px solid {{border}}}
QDialog#PriceListWhatsApp QPushButton#btnOpenChat{background:{{success}};color:{{on.primary}};border:1px solid {{success}}}
QDialog#PriceListWhatsApp QPushButton#btnOpenChat:disabled{background:{{surface.alt}};color:{{text.muted}};border-color:{{border}}}
QDialog#SaleBillEntry{background-color:{{surface}}}
QDialog#SaleBillEntry QLabel#lblGstBadges{font-size:11px;padding:0 6px}
QDialog#SaleBillEntry QLabel#lblContext{color:{{text.muted}};font-size:12px}
QDialog#SaleBillEntry QLabel#lblSourceList{color:{{text.muted}};font-size:11px}
QDialog#SaleBillEntry QFrame#frameQuick QToolButton[nexRole="iconTool"]{padding:2px}
QDialog#SaleBillEntry QFrame#frameHead QLabel{color:{{text.muted}};font-size:12px;font-weight:normal}
QDialog#SaleBillEntry QFrame#frameHead QLineEdit,QDialog#SaleBillEntry QFrame#frameTicks QLineEdit{padding:2px 7px}
QDialog#SaleBillEntry QFrame#frameHead QComboBox{padding:2px 28px 2px 8px}
QDialog#SaleBillEntry QFrame#frameHead QLineEdit:disabled{background-color:{{surface.alt}};color:{{text}}}
QDialog#SaleBillEntry QFrame#frameHead QLineEdit#txtBillRefno{background-color:{{surface.alt}};color:{{text.muted}}}
QDialog#SaleBillEntry QFrame#frameTicks QCheckBox{color:{{text}}}
QDialog#SaleBillEntry QFrame#frameTicks QLabel#lblRemarks{color:{{text.muted}};font-size:12px;font-weight:normal}
QDialog#SaleBillEntry QFrame#frameShipChip{background-color:{{primary.soft}};border:1px solid {{primary.soft.border}};border-radius:11px}
QDialog#SaleBillEntry QFrame#frameShipChip QLabel#lblTransport{color:{{primary}};font-size:11px;font-weight:700}
QDialog#SaleBillEntry QToolButton[nexRole="shipChip"]{background:transparent;border:1px solid transparent;border-radius:9px;color:{{text}};font-size:12px;font-weight:600;padding:1px 4px}
QDialog#SaleBillEntry QToolButton[nexRole="shipChip"]:focus{border:1px solid {{focus}}}
QDialog#SaleBillEntry QLabel#lblLineTag{background-color:{{primary}};color:{{on.primary}};border-radius:9px;font-size:11px;font-weight:700;padding:1px 8px}
QDialog#SaleBillEntry QLabel#lblStockInfo{color:{{text}};font-size:12px}
QDialog#SaleBillEntry QFrame#boxCharges NexTable#tblCharges{border:none;background-color:{{surface}}}
QDialog#SaleBillEntry QFrame#frameBand QLabel[nexRole="bandLabel"]{color:{{text.muted}};font-size:12px}
QDialog#SaleBillEntry QFrame#frameBand QLineEdit[nexRole="bandValue"],QDialog#SaleBillEntry QFrame#frameBand NexDoubleEdit[nexRole="bandValue"]{background:transparent;border:none;color:{{text}};font-size:12px;font-weight:600;padding:0;margin:0}
QDialog#SaleBillEntry QFrame#frameBand QLineEdit[nexRole="bandValue"][nexTone="danger"]{color:{{danger}};font-weight:700}
QDialog#SaleBillEntry QFrame#frameBand QLineEdit[nexRole="bandValue"][nexTone="warning"]{color:{{warning}};font-weight:700}
QDialog#SaleBillEntry QFrame#frameBand QLineEdit[nexRole="bandValue"][nexTone="success"]{color:{{success}};font-weight:700}
QDialog#SaleBillEntry QFrame#frameBand QLineEdit[nexRole="bandPill"]{background:transparent;border:none;color:{{text}};font-size:12px;font-weight:600;padding:0}
QDialog#SaleBillEntry QFrame#frameBand QLineEdit[nexRole="bandPill"][nexTone="danger"]{background-color:{{danger}};border-radius:8px;color:{{on.primary}};font-size:11px;font-weight:700;padding:0 8px}
QDialog#SaleBillEntry QFrame#frameBand QToolButton[nexRole="bandButton"]{background-color:{{surface}};border:1px solid {{border}};border-radius:4px;color:{{text}};font-size:11px;font-weight:700;padding:0 6px}
QDialog#SaleBillEntry QFrame#frameBand QToolButton[nexRole="bandButton"]:disabled{color:{{text.muted}}}
QDialog#SaleBillEntry QFrame#boxAccount QLabel[nexRole="bandLabel"],QDialog#SaleBillEntry QFrame#boxAccount QLineEdit[nexRole="bandValue"],QDialog#SaleBillEntry QFrame#boxAccount NexDoubleEdit[nexRole="bandValue"]{font-size:11px}
QDialog#SaleBillEntry QLabel#lblBillAmountSign{color:{{primary}};font-size:30px;font-weight:800}
QDialog#SaleBillEntry NexDoubleEdit#edtTotal,QDialog#SaleBillEntry NexDoubleEdit#edtTotal *{background:transparent;border:none;color:{{primary}};font-size:34px;font-weight:800;padding:0}
QDialog#SaleBillEntry QFrame#boxTender NexDoubleEdit[nexRole="bandValue"]{font-size:14px;font-weight:700}
QDialog#SaleBillEntry QFrame#boxTotals NexDoubleEdit#edtTaxableAmt{font-weight:800}
QDialog#SaleBillEntry QLabel#lblTotalSavings{color:{{text.muted}};font-size:12px}
QDialog#SaleBillEntry QFrame#frameBottom QPushButton{font-weight:700}
QDialog#SaleBillEntry QDialog#dlgStaff{background-color:{{surface}}}
QDialog[nexRole="page"]{background-color:{{surface}}}
QDialog[nexRole="page"][nexTone="alt"]{background-color:{{surface.alt}}}
QDialog[nexRole="pageAll"],QDialog[nexRole="pageAll"] QDialog{background-color:{{surface}}}
QDialog[nexRole="pageAll"][nexTone="alt"],QDialog[nexRole="pageAll"][nexTone="alt"] QDialog{background-color:{{surface.alt}}}
QLabel[nexRole="formTitle"]{color:{{text}};font-size:20px;font-weight:700}
QLabel[nexRole="panelTitle"]{color:{{text}};font-size:15px;font-weight:700}
QLabel[nexRole="bigFigure"]{color:{{text}};font-size:22px;font-weight:700}
QLabel[nexRole="bigFigure"][nexTone="danger"]{color:{{danger}}}
QLabel[nexRole="bigFigure"][nexTone="warning"]{color:{{warning}}}
QLabel[nexRole="bigFigure"][nexTone="success"]{color:{{success}}}
QLabel[nexRole="bigFigure"][nexTone="primary"]{color:{{primary}}}
QLabel[nexRole="bodyText"]{color:{{text}}}
QLabel[nexRole="bodyText"][nexTone="danger"]{color:{{danger}}}
QLabel[nexRole="bodyText"][nexTone="success"]{color:{{success}}}
QLabel[nexRole="bodyText"][nexTone="warning"]{color:{{warning}}}
QLabel[nexRole="bodyText"][nexTone="info"]{color:{{info}}}
QLabel[nexRole="bodyText"][nexTone="primary"]{color:{{primary}}}
QLabel[nexRole="smallText"]{color:{{text}};font-size:12px}
QLabel[nexRole="strongText"]{color:{{text}};font-weight:700}
QLabel[nexRole="strongText"][nexTone="danger"]{color:{{danger}};font-weight:700}
QLabel[nexRole="strongText"][nexTone="success"]{color:{{success}};font-weight:700}
QLabel[nexRole="strongText"][nexTone="warning"]{color:{{warning}};font-weight:700}
QLabel[nexRole="strongText"][nexTone="primary"]{color:{{primary}};font-weight:700}
QLabel[nexRole="boldText"]{font-weight:700}
QLabel[nexRole="semiText"]{color:{{text}};font-weight:600}
QLabel[nexRole="hintText"]{color:{{text.muted}};font-size:11px}
QLabel[nexRole="noteText"]{color:{{text.muted}};font-size:12px}
QLabel[nexRole="capText"]{color:{{text.muted}};font-size:11px;font-weight:700}
QLabel[nexRole="microCap"]{color:{{text.muted}};font-size:10px;font-weight:700}
QLabel[nexRole="codeText"]{color:{{text.muted}};font-family:monospace;font-size:10px}
QLabel[nexRole="sectionHead"]{color:{{primary}};font-size:12px;font-weight:700}
QLabel[nexRole="sectionHead"][nexTone="large"]{color:{{primary}};font-size:13px;font-weight:700}
QLabel[nexRole="sectionHead"][nexTone="small"]{color:{{primary}};font-size:11px;font-weight:700}
QLabel[nexRole="tag"][nexTone="success"]{background-color:{{success.bg}};color:{{success}}}
QLabel[nexRole="tag"][nexTone="warning"]{background-color:{{warning.bg}};color:{{warning}}}
QLabel[nexRole="tag"][nexTone="danger"]{background-color:{{danger.bg}};color:{{danger}}}
QLabel[nexRole="tag"][nexTone="info"]{background-color:{{info.bg}};color:{{info}}}
QLabel[nexRole="tag"][nexTone="primary"]{background-color:{{primary.soft}};color:{{primary}}}
QLabel[nexRole="tagSolid"][nexTone="info"]{background-color:{{info}};color:{{on.primary}}}
QLabel[nexRole="tagSolid"][nexTone="success"]{background-color:{{success}};color:{{on.primary}}}
QLabel[nexRole="tagSolid"][nexTone="danger"]{background-color:{{danger}};color:{{on.primary}}}
QLabel[nexRole="tagSolid"][nexTone="primary"]{background-color:{{primary}};color:{{on.primary}}}
QLabel[nexRole="statusPill"][nexTone="warning"]{background-color:{{warning.bg}};border-radius:10px;color:{{warning}};font-size:11px;font-weight:700;padding:3px 12px}
QLabel[nexRole="statusPill"][nexTone="danger"]{background-color:{{danger.bg}};border-radius:10px;color:{{danger}};font-size:11px;font-weight:700;padding:3px 12px}
QLabel[nexRole="statusPill"][nexTone="success"]{background-color:{{success.bg}};border-radius:10px;color:{{success}};font-size:11px;font-weight:700;padding:3px 12px}
*[nexRole="clear"]{background-color:transparent;border:none}
*[nexRole="clearBg"]{background-color:transparent}
QLabel[nexRole="clearText"]{background-color:transparent;color:{{text}}}
QLabel[nexRole="clearHint"]{background-color:transparent;color:{{text.muted}};font-size:11px}
QWidget[nexRole="surfaceCard"]{background-color:{{surface}};border:1px solid {{border}};border-radius:6px}
QWidget[nexRole="surfaceCard"][nexTone="alt"]{background-color:{{surface.alt}};border:1px solid {{border}};border-radius:6px}
QWidget[nexRole="surfaceCard"][nexTone="large"]{background-color:{{surface}};border:1px solid {{border}};border-radius:8px}
QWidget[nexRole="surfaceCard"][nexTone="small"]{background-color:{{surface}};border:1px solid {{border}};border-radius:4px}
QWidget[nexRole="surfaceCard"][nexTone="warning"]{background-color:{{warning.bg}};border:1px solid {{warning}};border-radius:6px}
QProgressBar[nexRole="usageBar"]{background-color:{{border}};border:none;border-radius:4px}
QProgressBar[nexRole="usageBar"]::chunk{background-color:{{success}};border-radius:4px}
QProgressBar[nexRole="usageBar"][nexTone="warning"]::chunk{background-color:{{warning}}}
QProgressBar[nexRole="usageBar"][nexTone="danger"]::chunk{background-color:{{danger}}}
QWidget[nexRole="surfaceCard"][nexTone="success"]{background-color:{{success.bg}};border:1px solid {{success}};border-radius:6px}
QWidget[nexRole="surfaceCard"][nexTone="danger"]{background-color:{{danger.bg}};border:1px solid {{danger}};border-radius:6px}
QWidget[nexRole="surfaceBox"]{background-color:{{surface}}}
QWidget[nexRole="surfaceFlat"]{background-color:{{surface}};border:none}
QWidget[nexRole="footerBar"]{background-color:{{surface}};border-top:1px solid {{border}}}
QWidget[nexRole="rule"]{color:{{border}}}
QWidget[nexRole="rule"][nexTone="thin"]{color:{{border}};max-height:1px}
QWidget[nexRole="ruleBottom"]{background-color:transparent;border:none;border-bottom:1px solid {{border}}}
QWidget[nexRole="ruleTop"]{background-color:transparent;border:none;border-top:1px solid {{border}}}
QPushButton[nexRole="outline"]{background-color:{{surface}};border:1px solid {{border}};border-radius:6px;color:{{text}};padding:6px 14px}
QPushButton[nexRole="solid"]{background-color:{{primary}};border:1px solid {{primary}};border-radius:6px;color:{{on.primary}};font-weight:700;padding:6px 16px}
QToolButton[nexRole="iconTool"]{background-color:{{surface}};border:1px solid {{border}};border-radius:6px;padding:2px}
QToolButton[nexRole="iconTool"]:hover{background-color:{{surface.alt}}}
QToolButton[nexRole="iconTool"]:disabled{background-color:{{surface.alt}};border:1px solid {{surface.alt}}}
QLineEdit[nexRole="lockable"]:read-only{background-color:{{surface.alt}};color:{{text.muted}}}
QLineEdit[nexRole="lockable"][nexTone="plain"]:read-only{background-color:{{surface}};color:{{text}}}
QLineEdit[nexRole="boxed"]{background-color:{{surface.alt}};color:{{text.muted}}}
QLineEdit[nexRole="boxBold"]{font-weight:700}
QTableWidget[nexRole="plainGrid"]{background-color:{{surface}}}
QLabel[nexRole="statusPill"][nexTone="neutral"]{background-color:{{surface.alt}};border-radius:10px;color:{{text.muted}};font-size:11px;font-weight:700;padding:3px 12px}
QLabel[nexRole="statusPill"][nexTone="info"]{background-color:{{info.bg}};border-radius:10px;color:{{info}};font-size:11px;font-weight:700;padding:3px 12px}
QLabel[nexRole="tag"][nexTone="neutral"]{background-color:{{surface.alt}};color:{{text.muted}}}
QWidget[nexRole="kpiTile"]{background-color:{{surface}};border:1px solid {{border}};border-left:4px solid {{text}};border-radius:6px}
QWidget[nexRole="kpiTile"][nexTone="warning"]{background-color:{{surface}};border:1px solid {{border}};border-left:4px solid {{warning}};border-radius:6px}
QWidget[nexRole="kpiTile"][nexTone="danger"]{background-color:{{surface}};border:1px solid {{border}};border-left:4px solid {{danger}};border-radius:6px}
QWidget[nexRole="kpiTile"][nexTone="info"]{background-color:{{surface}};border:1px solid {{border}};border-left:4px solid {{info}};border-radius:6px}
QWidget[nexRole="kpiTile"][nexTone="success"]{background-color:{{surface}};border:1px solid {{border}};border-left:4px solid {{success}};border-radius:6px}
QWidget[nexRole="kpiTile"][nexTone="primary"]{background-color:{{surface}};border:1px solid {{border}};border-left:4px solid {{primary}};border-radius:6px}
QLineEdit[nexTone="error"],QLineEdit[nexTone="error"]:focus,QComboBox[nexTone="error"]{border:2px solid {{danger}}}
QWidget#LoginWindow QFrame#frameSignIn{border:1px solid {{border}};border-right:none}
QWidget#LoginWindow QFrame#framePanelHost{border:1px solid {{border}};border-left:none}
$qss_v89$;
    v_id    integer;
    v_cur   text;
    v_known text[] := ARRAY[
        'b13900f3463118fc83c3a79f0f19a1ae',   -- migration 20261001140000 seed (v1)
        'ec418bdccb8a324a7c3803d2a4d0b921',   -- seed-template-v2.qss
        'bb7e9a98dd9b2881365aa72a977972b1',   -- seed-template-v3.qss
        '054ff2cfb628a4db10f15d05c6857c60',   -- seed-template-v4.qss
        'dbb96edb35d77baae2433baf6922ea07',   -- seed-template-v5.qss
        '6ebd6689e50e3b1d17d5d4d4e99848df',   -- seed-template-v6.qss
        '5093b4f7b372e4d8378a9ea820d24175',   -- seed-template-v7.qss
        '1ad8d3f35eeacfe6ed7eab6991a22850',   -- seed-template-v8.qss
        '5ffcd4b88cb5377a12b45e36305e074e',   -- seed-template-v9.qss
        'bf46af8edfaaeda80084770d40247b79',   -- seed-template-v10.qss
        '06eb30b6b2860a158524783d91a2e35d',   -- seed-template-v11.qss
        '140d8d57a9af3314ce83c30e3cf99268',   -- seed-template-v12.qss
        'dab6223a3a881b798d6ae934ebcd0649',   -- seed-template-v13.qss
        '0522089eadf55f7361f36dcd9336a16a',   -- seed-template-v14.qss
        '273fcd91d9ff1366fbc0b1624196378e',   -- seed-template-v15.qss
        '000c3791a1f71a776678f3bdfbec5bd3',   -- seed-template-v16.qss
        '0c8e10ea7aa05cb6edff757e98fdcbee',   -- seed-template-v17.qss
        '248b1016aae06f9f1031d4e754e3e6d5',   -- seed-template-v18.qss
        '59a12061f1b44c021a31365b3317ff89',   -- seed-template-v18c.qss
        'e827b29ebbb9fda413c664fe28ffc5b3',   -- seed-template-v19.qss
        'c47df50c180f1e7d8445d4b6ea2ab262',   -- seed-template-v20.qss
        '770dd78a7a66af93d952b02e0b3a821b',   -- seed-template-v21.qss
        '48eaf8c9caeb5030bb2e5be52828747b',   -- seed-template-v22.qss
        '824ad7722e57d6a845502175372d36ac',   -- seed-template-v23.qss
        '64a1a2e006c7ce14e078079d06e9637e',   -- seed-template-v24.qss
        '97d88098f41fb83e31c99a0e921cb227',   -- seed-template-v25.qss
        '32bf64345a3b85e571b086c933b4de21',   -- seed-template-v26.qss
        'de94eb2c0101e938b10087607292ebdd',   -- seed-template-v27.qss
        '8d0e43ad918965df365911236650d4c0',   -- seed-template-v28.qss
        'f8af6d8699069b86e2e76fd278782b3c',   -- seed-template-v29.qss
        '033b327814f1ebe048ba1e6007db134a',   -- seed-template-v30.qss
        '199230d0d2b8c715efb68a68235fe792',   -- seed-template-v31.qss
        '57365cb671daecb251e66dc89acb82ad',   -- seed-template-v32.qss
        'a28d7b39b3349d17c4ffb1b93bdf0bd3',   -- seed-template-v33.qss
        '7eabc35b8c4501a10d351e8fbc23e66e',   -- seed-template-v34.qss
        'd11e7f4dfc3be03990f4f699ffe91fa6',   -- seed-template-v35.qss
        '3cfd946a122325278c0e21d849c96dcf',   -- seed-template-v36.qss
        '88e6bda502c8e868bd779c16858f5cc8',   -- seed-template-v37.qss
        'e5bee3a0a0954d36b25f910dae0f1394',   -- seed-template-v38.qss
        'd70c433f551754d9e227e9e8b9df79a4',   -- seed-template-v39.qss
        '71dd0c46ad7d472b5c4a9f41dcf03809',   -- seed-template-v40.qss
        'e34e777ccda62433d08006dcd854a33b',   -- seed-template-v41.qss
        '269cfac5220929355c478fbee91cd120',   -- seed-template-v42.qss
        '5680992be9542f3965d111dd750f8550',   -- seed-template-v43.qss
        '8d13a5e8f5e53cb1ebda19bc9d58e887',   -- seed-template-v44.qss
        '113a1ba9b99644276dde40f0db86aa37',   -- seed-template-v45.qss
        'c0ff4bb1d951225f9b0963f205509ac8',   -- seed-template-v46.qss
        'deaa86170a5184c46d5255258a2b19f5',   -- seed-template-v47.qss
        '1b7a729436d42e0ea2edf3592c59edbc',   -- seed-template-v1.qss without its final newline
        'f197a8b0f14739c3b90879e684765871',   -- seed-template-v2.qss without its final newline
        'd9ccf4b1f8859d2c9b2b7db09d6d25f7',   -- seed-template-v3.qss without its final newline
        'aa33e76c9f6067225c898ef522321752',   -- seed-template-v4.qss without its final newline
        '16300b8dab205e939089267fc25c0a29',   -- seed-template-v5.qss without its final newline
        '07123d93f6189e14d454d97898b622f7',   -- seed-template-v6.qss without its final newline
        '1b94363cf4272f9d3bdeac4f04180672',   -- seed-template-v7.qss without its final newline
        'f71d57844da0e46f0f886482e616f2e8',   -- seed-template-v8.qss without its final newline
        '25d3a8376b7d52a28ba46a35cc0df608',   -- seed-template-v9.qss without its final newline
        '89e47c663187a4f97f9dfde70e279fcb',   -- seed-template-v10.qss without its final newline
        '2f0062bd004d99e1d73a3f682f8c152d',   -- seed-template-v11.qss without its final newline
        'd1c1458949709c352f5f61e9237400de',   -- seed-template-v12.qss without its final newline
        'f44c05e67faa89c991bf99eb1a34523b',   -- seed-template-v13.qss without its final newline
        'f686a2a9ceaa3235950f98e2bc5c4366',   -- seed-template-v14.qss without its final newline
        '02b2d20786d68fa780349410ab734662',   -- seed-template-v15.qss without its final newline
        'd9e407b9447058bb6052696ced14c0f0',   -- seed-template-v16.qss without its final newline
        '93f8b3722df18931d03077271f462064',   -- seed-template-v17.qss without its final newline
        'fe9078dfa60bfaa02c63547303df05c5',   -- seed-template-v18.qss without its final newline
        '4c64b64c915df1bcbd92208a5791d555',   -- seed-template-v18c.qss without its final newline
        '407947370706044b34832cff041d1cd5',   -- seed-template-v19.qss without its final newline
        '8c01ca33ba7b16002c10e4906ffcc26d',   -- seed-template-v28.qss without its final newline
        'da226b657f0216823d4d36fea164e6dc',   -- seed-template-v29.qss without its final newline
        'fe289e1732aa343b77e6e2b26a6c404b',   -- seed-template-v30.qss without its final newline
        '139fb1f779053046e2a929891bac20a1',   -- seed-template-v31.qss without its final newline
        'e04304498cf26c2f4a6e3578bdfeceb7',   -- seed-template-v32.qss without its final newline
        'f647fdbb49c8a2e832613ff778612ad7',   -- seed-template-v33.qss without its final newline
        '7a7ecb89e2e176a609cd921e7307231e',   -- seed-template-v34.qss without its final newline
        '4ae9d6de4fe7ba0670365d561b8f37e2',   -- seed-template-v35.qss without its final newline
        'dad1c2b072ddc270b71929adb5664b46',   -- seed-template-v36.qss without its final newline
        '33dfe97f7c673a9a37bd1836df32324d',   -- seed-template-v37.qss without its final newline
        '92c518a8f3e5f370bbbfc8f6d2e39eb6',   -- seed-template-v38.qss without its final newline
        '991d39ea5527634b40125f3d3e46677d',   -- seed-template-v39.qss without its final newline
        '87869cd7e9ea639b6100fd8ec81572f4',   -- seed-template-v40.qss without its final newline
        '7177c110ffa656234ed6b0a9381ab78b',   -- seed-template-v41.qss without its final newline
        '3f4bede3ad9a5979904072c50d805851',   -- seed-template-v42.qss without its final newline
        'b2eabc60b2f66be98adbd9aacba534a9',   -- seed-template-v43.qss without its final newline
        '6e4769ee754b988796f18e3361b755e6',   -- seed-template-v44.qss without its final newline
        'da1be7f81ca34da5a30985de3841c325',   -- seed-template-v45.qss without its final newline
        'c39c29f3f273a272cda93df0de3366f9',   -- seed-template-v46.qss without its final newline
        '2b306b67638bff89960d05d1aafb1e3c',   -- seed-template-v47.qss without its final newline
        '634b89cc6f8ab7ab9cfaa1c9e05e5859',   -- seed-template-v48.qss
        '95af0fae99cd573ec9bdb3997f194ddc',   -- seed-template-v48.qss without its final newline
        '23dd91c253f344fb9fdb930cf7e6d8af',   -- seed-template-v49.qss
        '5b42b9fc7ad8226a06b3bb9648a31edf',   -- seed-template-v49.qss without its final newline
        'c41b3ba669cf7fea1f99917b6994f97e',   -- seed-template-v50.qss
        '316ca741e6d39720c0733df7f0a716b9',   -- seed-template-v50.qss without its final newline
        'e04a2aa3423ea4e9a3f69fd9cc108e61',   -- seed-template-v51.qss
        'eded45f6ea04ce3b141617240e6e72ba',   -- seed-template-v51.qss without its final newline
        '9e6fa268d481aad1215d204dc8e75483',   -- seed-template-v52.qss
        '0b2a337413bbaf83540f5823c36f7733',   -- seed-template-v52.qss without its final newline
        '32a585c321c5ec9699ddca96e114bacd',   -- seed-template-v53.qss without its final newline
        '8fd90fc9e0e7f280a84d848358f944f2',   -- seed-template-v53.qss
        '9a2deabd48a23fe4c8fb386c87ceaf5b',   -- seed-template-v54.qss
        '2ce705369323879d6d0712b2811064ab',   -- seed-template-v54.qss without its final newline
        'a5493249a23e807c760d89993c6dae9e',   -- seed-template-v55.qss without its final newline
        '505a297cd484054b6a9541eeddcf34dd',   -- seed-template-v55.qss
        'e87727fdd54599447267219c543ee3f5',   -- seed-template-v56.qss
        '253876c40f229957ac7546d00c8739cd',   -- seed-template-v56.qss without its final newline
        'de9048d51ba934aa0b79c3086d8028f0',   -- seed-template-v57.qss
        'eb13072b3e86b4969176856ccb2db1ae',   -- seed-template-v57.qss without its final newline
        '7c0fab32e09c6b89568420726bf7c1a4',   -- seed-template-v58.qss
        'bb83a2e38084bed40571ab7d0407110b',   -- seed-template-v58.qss without its final newline
        '265794eda9f68eaabef1bd5d8f762b90',   -- seed-template-v59.qss
        '39edc7d890437107b14d32922d9d5cc0',   -- seed-template-v59.qss without its final newline
        '972e817dbb4c7104eb6988b6135f82a4',   -- seed-template-v60.qss
        '440a63c36235279281a8643baed2ce0c',   -- seed-template-v60.qss without its final newline
        'a2461466319832f5ce3b240cf37b91e9',   -- seed-template-v61.qss
        '02c22f9a9f03b6b040c8481619ff8913',   -- seed-template-v61.qss without its final newline
        'd29b73e078636fcb47b56847ea8a7b01',   -- seed-template-v62.qss
        'b6ce7d549e0e99a114bd7b038f951e63',   -- seed-template-v62.qss without its final newline
        '2bf5951bf95f51176d86ea51ee6cfcbe',   -- seed-template-v63.qss
        '309afcd51ebafca770df384cbda8c52e',   -- seed-template-v63.qss without its final newline
        'd21bde5afbac6cc79536965c7d12009e',   -- seed-template-v64.qss
        '05968e97df7bbb3b6d1a96c1459edeca',   -- seed-template-v64.qss without its final newline
        'ebb14c202da20254ce43867ff1185129',   -- seed-template-v65.qss
        '10dfee4d0f6b3269a3f876b9ed2901fc',   -- seed-template-v65.qss without its final newline
        'ffdcfa68c6980103765c09addc66d6de',   -- seed-template-v66.qss
        '0d13807e800b0be283dff0f898ee9c22',   -- seed-template-v66.qss without its final newline
        'a11ff807d97545699e56de605085f3cc',   -- seed-template-v67.qss
        '7b063f862f83f7c037c7835942843dde',   -- seed-template-v67.qss without its final newline
        'af5825fa926dae6b0196b7729f007a02',   -- seed-template-v68.qss
        '5338302ebd7cf2df9f72bed99faa043a',   -- seed-template-v68.qss without its final newline
        '5b100fe30e0df969aabd98773cacdcac',   -- seed-template-v69.qss
        '3301f2d46ebe6d00afceb4bde43b6f25',   -- seed-template-v69.qss without its final newline
        'b7e5a919752c7e3e464795a4126d9339',   -- seed-template-v70.qss
        '8cbf8e28b8a03b2549742b61758c7fca',   -- seed-template-v70.qss without its final newline
        'e38f4008a017cad88381d2385e7cdad8',   -- seed-template-v71.qss
        '0f1e420c4bedd4e5e8ae160bf6911246',   -- seed-template-v71.qss without its final newline
        'd54caed21ca90aa533b749693b3628f1',   -- seed-template-v72.qss
        '8df332264a7bb38b1fb513c2d101b96a',   -- seed-template-v72.qss without its final newline
        '081ff34f1c8f9bad8180f1bb05c79365',   -- seed-template-v73.qss
        '05c65b1c24df28df56f79e369dcf5335',   -- seed-template-v73.qss without its final newline
        '893f3c698b7c7254368a918d6f0ee31f',   -- seed-template-v74.qss
        'b1b654152549b5c724dd624fd431e8bb',   -- seed-template-v74.qss without its final newline
        '0575dbfc9be6258025d7f308ff21ce7a',   -- seed-template-v75.qss
        '58117ce9785fc8b4dbec3f06e49fe055',   -- seed-template-v75.qss without its final newline
        'd74f4c5c969bffaf85cae7aaadad074e',   -- seed-template-v76.qss
        '2494809891b77123a0bef53d1d99ab0f',   -- seed-template-v76.qss without its final newline
        '2af9c20438eb3e044ee91d2839ab51d2',   -- seed-template-v77.qss
        'bee07442f49ba3153d8ab3c8774eb3df',   -- seed-template-v77.qss without its final newline
        'bc7faff4292ca9c380fdaefc63ff4f32',   -- seed-template-v78.qss
        '47a966e4bd1b993a4481b1cc867e42d4',   -- seed-template-v78.qss without its final newline
        '2760488f3a7e9cb65e660c3a97d4927e',   -- seed-template-v79.qss
        '28492dbf6787709ad4fe6e0537d43bd5',   -- seed-template-v79.qss without its final newline
        '8533f8c0206e2ea28d9f89990f717eed',   -- seed-template-v80.qss
        '6180a99a918915051a100893758d0d7d',   -- seed-template-v80.qss without its final newline
        'abe304c1e8aa3bad47b197be4086bf5e',   -- seed-template-v81.qss
        '9009f565047cca0e04a95c3001a331a5',   -- seed-template-v81.qss without its final newline
        '27e2194509192865cff82504c15d22d5',   -- seed-template-v83.qss
        '06b22ac55091909e48aeb0021a87d632',   -- seed-template-v83.qss without its final newline
        '9dacd6950a132ee3566052a8f490bfbc',   -- seed-template-v84.qss
        '9f9a8e3e9eee79e8ba185e4a080e44ce',   -- seed-template-v84.qss without its final newline
        '7aec7419e2eebf57bb7423656f61d577',   -- seed-template-v85.qss
        'effe0c65cf817127d8def6e9b90752f8',   -- seed-template-v85.qss without its final newline
        '37606c70c16a8cf492142eb8d6b23e7a',   -- seed-template-v86.qss
        'e390b45e8ae05bdceb9e0c1581311e0a',   -- seed-template-v86.qss without its final newline
        'e77aefadef7839b82fa467be58a271bd',   -- seed-template-v87.qss
        'd591ba8bd413af68bcfd10b78500770b',   -- seed-template-v87.qss without its final newline
        'cd4e887a9bbbb9cd3dcf623830245a48',   -- seed-template-v88.qss
        '4e6def1eefbc552ae1caa8f3982c4c93'    -- seed-template-v88.qss without its final newline
    ];
BEGIN
    IF to_regclass('public.app_theme_template') IS NULL THEN
        RAISE NOTICE 'app theme v89: no app_theme_template table, nothing to do';
        RETURN;
    END IF;

    SELECT tpl_id, tpl_qss INTO v_id, v_cur
      FROM public.app_theme_template
     WHERE tpl_is_active = true AND tpl_is_deleted = false
     ORDER BY tpl_id
     LIMIT 1;

    IF v_id IS NULL THEN
        RAISE NOTICE 'app theme v89: no active template row, nothing to do';
        RETURN;
    END IF;

    IF md5(v_cur) = md5(v_new) THEN
        RAISE NOTICE 'app theme v89: template % already holds v89', v_id;
        RETURN;
    END IF;

    IF NOT (md5(v_cur) = ANY (v_known)) THEN
        RAISE NOTICE 'app theme v89: template % was changed on this server (md5 %), left alone — publish v89 from share/theme/seed-template-v89.qss by hand if wanted', v_id, md5(v_cur);
        RETURN;
    END IF;

    UPDATE public.app_theme_template
       SET tpl_qss         = v_new,
           tpl_remarks     = 'v89: v88 + the Quotation screen in the Sales Bill look; stored minified (no comments)',
           tpl_modified_on = now()
     WHERE tpl_id = v_id;

    RAISE NOTICE 'app theme v89: template % updated (was md5 %)', v_id, md5(v_cur);
END $mig$;

-- ═══════════════════════════════════════════════════════════════════════════════════
--  THE COMMENTED SOURCE of the text above (share/theme/quotation-look-2026-12-28/v89/seed-template-v89-source.qss,
--  md5 fe2377082f18a89900b959da478787b6, 593530 bytes, 7500 lines). Comment lines only: nothing
--  below runs or is stored. For v90 edit the share copy of this text, then minify it as build_v89.py does.
-- ═══════════════════════════════════════════════════════════════════════════════════
-- /* ═══ v88 = v87 (below, with its own note) + 6 rules after the surfaceCard rules: the usageBar role (4) and the
--    surfaceCard tones success and danger (2). Made by build_v88.py ═══ */
-- /* ═══ v87 = v86 (below, with its own note) with the 39 old message-box rules replaced by 28 in the theme's colours,
--    + 1 rule for a wrong field, + 2 rules for the login window's thin edge. Made by build_v87.py ═══ */
-- /* ═══ v86 = v85 (below, with its own note) + 5 rules: bigFigure tones and kpiTile primary. Made by build-v86/build_v86.py ═══ */
-- /* ═══ v85 = v84 (below, with its own note) + 3 rules: End Shift's locked notes look grey. Made by build-v85/build_v85.py ═══ */
-- /* ═══ v84: the SOURCE of the theme template. build-v84/build_v84.py made this file and the stored copy
--    seed-template-v84.qss (no comments, one rule per line, the same rules in the same order).
--    v84 = v83 (below, with its own note) with three Sales Bill rules changed: a white page and captions that are
--    not bold, as on Sales Return. v82 is reserved for the theme-roles deletion step. ═══ */
-- /* ═══ v83: the SOURCE of the theme template. build-v83/build_v83.py made this file and the stored copy
--    seed-template-v83.qss (no comments, one rule per line, the same rules in the same order).
--    v83 = v81 (below, with its own note) with five check box rules changed (the transparent background hid the box
--    outline) and seven rules added for PurchaseSourceDialog. v82 is reserved for the theme-roles deletion step. ═══ */
-- /* ═══ v81 (DRAFT, not published): the SOURCE of the theme template. build-v81/build_v81.py made this file and the
--    stored copy share/theme/seed-template-v81.qss (no comments, one rule per line, the same rules in the same order).
--    v81 = v80 (below, with its own note) with two changes, both on the Sales Bill's own rules (QDialog#SaleBillEntry):
--    the old SaleBillEntry section (39 rules) is OUT, and the Sales Bill v7 block (36 rules, tokens only) is IN,
--    right before Part R. Its look needs NexERP's Sales Bill v7 build (build-v81/README-v81.md). No theme-roles
--    batch cut: B6's parts all stay (B7's version deletes them). Part R last. ═══ */
-- /* ═══ v80 (DRAFT, not published): the SOURCE of the theme template. build-v80/build_v80.py made this file and the
--    stored copy share/theme/seed-template-v80.qss (no comments, one rule per line, the same rules in the same order).
--    v80 = v79 (below, with its own note) less B5's 160 "replace by role" parts (114 whole rules; each line
--    "v80 (B5): folded into its role" marks one), the theme roles batch B6's version under lag mode (owner Q1 (R):
--    a version deletes the PREVIOUS batch's parts; B5's marks are in NexERP since 3714714). B5's 21 HELD parts
--    stay (roles-kit/build_batch.py HOLD: H1 the Stock Conversion pills, H7 value changes, H8 generic parts over id
--    parts, X1), and B2's 83 and B1's 3 as in v79. Plus the FOLLOW-UP 17-12: two scoped rules, "v80 FOLLOW-UP", that
--    give the PI / PO totals labels back v78's transparent background. B6's parts all stay. Part R last. ═══ */
-- /* ═══ v79 (DRAFT, not published): the SOURCE of the theme template. build-v79/build_v79.py made this file and the
--    stored copy share/theme/seed-template-v79.qss (no comments, one rule per line, the same rules in the same order).
--    v79 = v78 (below, with its own note) less B2's 129 "replace by role" parts (107 whole rules; each line
--    "v79 (B2): folded into its role" marks one), the theme roles batch B5's version under lag mode (owner Q1 (R):
--    a version deletes the PREVIOUS batch's parts; B2's marks are in NexERP since ae0f6eb). B2's 83 HELD parts
--    stay (roles-kit/build_batch.py HOLD H1-H7: status pills, read-only edits, PI tone pills, sectionRule, lblHint,
--    the PR picker's caps, value changes), and B1's 3. B5's parts all stay (B6's version deletes them). Part R last. ═══ */
-- /* ═══ v78 (DRAFT, not published): the SOURCE of the theme template. build-v78/build_v78.py made this file and the
--    stored copy share/theme/seed-template-v78.qss (no comments, one rule per line, the same rules in the same order).
--    v78 = v77 (below, with its own note) less B1's 24 "replace by role" parts (22 whole rules; each line
--    "v78 (B1): folded into its role" marks one), the theme roles batch B2's version under lag mode (owner Q1 (R):
--    a version deletes the PREVIOUS batch's parts; B1's marks are in NexERP since 1dcb1fe). B1's 3 HELD parts
--    stay (roles-kit/build_batch.py HOLD: TxnHistoryDialog x2, nexTokenFrame QLineEdit). Part R stays last. ═══ */
-- /* ═══ v77 (DRAFT, not published): the SOURCE of the theme template. build-v77/build_v77.py made this file and the
--    stored copy share/theme/seed-template-v77.qss (no comments, one rule per line, the same rules in the same order).
--    v77 = v76 (below, with its own note) with, in place: the dlgTitle / dlgMuted / noteHint colours as their tokens
--    (TR-02, the same values) and 26 dead selector parts cut (TR-03, no widget has their names); + at the END:
--    Part R, the core roles (TR-01). ═══ */
-- /* ═══ v76 (DRAFT, not published): the SOURCE of the theme template. build-v76/build_v76.py made this file and
--    the stored copy share/theme/seed-template-v76.qss (no comments, one rule per line, the same rules in the same
--    order). For v77 build-v77/build_v77.py reads THIS file; never edit the stored copy.
--    v76 = v75 (below, with its own note, every byte kept) + at the END: block-price-list-1214.qss, the Price List
--    report (menu 317) and its four popups, every selector under its own root (QDialog#PriceListEntry, #PriceListMore,
--    #PriceListTemplates, #PriceListTemplateSave, #PriceListWhatsApp). ═══ */
-- /* ═══ v75 (DRAFT 2026-12-14, not published): the SOURCE of the theme template. build-v75/build_v75.py made this file
--    and the stored copy share/theme/seed-template-v75.qss (no comments, one rule per line, the same rules in the same
--    order). For v76 edit THIS file (copy it to build-v76/), never the stored copy.
--    v75 = v74 (below, with its own note) with, in place: the Login window section kept as an OLD-BUILD COMPAT
--    part (v74's 17 login rules, as the live template holds them) and after it block-login-1215.qss (the login,
--    design B "Modules" at 640 x 480, owner 15-12: tokens only, every rule under a frame only the new login
--    has), and Part B's MenuWindow QLabel#lblAppName / #lblSubTitle
--    rules kept in place as OLD-BUILD COMPAT (the new header shows the logo only; an old build still has the
--    labels); + at the END: block-shell-1214.qss (the workspace colour, and the DARK base:
--    MenuWindow[nexBase="DARK"] draws the top bar and the status bar in menu.bg / menu.fg - MAROON DARK).
--    Both compat parts go one version after every PC runs the new build (15-12, the UI-batch review's S1). ═══ */
-- /* ═══ v74 (DRAFT 2026-12-13, not published): the SOURCE of the theme template. build-v74/build_v74.py made this file
--    and the stored copy share/theme/seed-template-v74.qss (no comments, one rule per line, the same rules in the same
--    order). For v75 edit THIS file (copy it to build-v75/), never the stored copy.
--    v74 = v73 (below, unchanged, with its own note) + at the END (later rules win): block-ask-nexerp-1213.qss
--    (Ask NexERP, menu 315: QDialog#AskNexerpEntry, QDialog#AskSaveDialog, QDialog#AskCatalogueDialog). ═══ */
-- /* ═══ v73 (2026-12-12): the SOURCE of the theme template. build-v73/build_v73.py made this file and the stored copy.
--    The database holds the MINIFIED copy, share/theme/seed-template-v73.qss: no comments, one rule per line, the same
--    rules in the same order (build-v73/check_v73.txt, section M). For v74 edit THIS file (copy it to build-v74/), never
--    the stored one. House rule (theme/HOUSE-RULE.md): a new form uses the shared roles (NexStyle role / tone / badge);
--    a truly unique look goes in that form's own extras block, never in this app-wide sheet.
--    v73 = v72 + three blocks at the END (later rules win): block-grn-pending-1202.qss (Pending GRNs, menu 310, its GRNI
--    books window, Purchase Entry's GRN-line list), block-kit-p1-b2-1209.qss (To Pack, menu 42, and the Make's sticker
--    pill on Stock Conversion, menu 43), block-master-import-1212.qss (Customer / Supplier Import, menus 313 / 314).
--    Cut from v72 (selectors of v71's blocks that reach no widget at NexERP a7db951; a whole rule cut leaves a
--    one-line note where it stood):
--      - QDialog#ItemEntry QFrame#ruleBasicInfo_4 *
--      - QDialog#ItemEntry QFrame#ruleBasicInfo_3 *
--      - QDialog#ItemEntry QFrame#ruleUnitConversion *
--      - QDialog#ItemEntry QFrame#ruleBasicInfo_2 *
--      - QDialog#ItemEntry QLineEdit#txtCanMakeNow
--      - QDialog#PurchaseOrderEntry QScrollArea#scrollBody
--      - QDialog#PurchaseOrderEntry QWidget#orderBody
--      - QDialog#PurchaseOrderEntry QLabel[nexRole="sectionTitle"]
--      - QDialog#PurchaseOrderEntry QLabel[nexRole="sectionHint"]
--      - QDialog#PurchaseOrderEntry QFrame#sectionRule
--      - QDialog#PurchaseOrderEntry QFrame#totalsStrip
--      - QDialog#PurchaseOrderEntry QFrame#totalsStrip QLabel[nexRole="stripCap"]
--      - QDialog#PurchaseOrderEntry QFrame#totalsStrip QLabel[nexRole="stripValue"]
--      - QDialog#PurchaseOrderEntry QFrame#totalsStrip QLabel[nexRole="stripValueStrong"]
--      - QDialog#PurchaseOrderEntry QFrame#totalsStrip QLabel[nexTone="good"]
--      - QDialog#PurchaseOrderEntry QFrame#totalsStrip QLabel[nexTone="warn"]
--      - QDialog#PurchaseOrderEntry QFrame#totalsStrip QLabel[nexTone="bad"]
--      - QDialog#PurchaseOrderEntry QFrame#totalsStrip QLabel[nexTone="muted"]
--      - QDialog#PurchaseOrderEntry QFrame#ruleHeader
--      - QDialog#PurchaseOrderEntry QFrame#ruleLines
--      - QDialog#PurchaseOrderEntry QFrame#ruleCharges
--      - QDialog#GrnEntry QLineEdit#txtReceivedBy:read-only
--      - QDialog#GrnEntry QLabel#lblAllocPlaceholder
--      - QDialog#GrnEntry QFrame#totalsStrip QLabel[nexTone="good"]
--      - QDialog#GrnEntry QFrame#warnStrip
--      - QDialog#GrnEntry QFrame#warnStrip QLabel[nexRole="issuePill"]
--      - QDialog#GrnEntry QFrame#warnStrip QLabel[nexRole="issuePill"][nexTone="refuse"]
--      - QDialog#GrnEntry QFrame#warnStrip QLabel[nexRole="issueCode"]
--      - QDialog#GrnEntry QFrame#warnStrip QLabel[nexRole="issueCode"][nexTone="refuse"]
--      - QDialog#GrnEntry QFrame#warnStrip QLabel[nexRole="issueText"]
--      - QDialog#GrnEntry QFrame#warnStrip QCheckBox#chkOverride
--    Kept although build-v72/check_v72.txt listed it dead: QDialog#PurchaseOrderEntry QLabel#lblHint. It reaches the
--    Attach window's QLabel#lblHint (PurchaseAttachDialog, made with the PO as its parent). ═══ */
--
-- /* ═══════════════════════════════════════════════════════════════════════
--    NEXERP theme template — v46 (2026-10-29): v45 + the Supplier Dues block (menu 297) at the end. Earlier history: v6 (2026-10-01) A, B, D, C — the whole app
--    app_theme_template.tpl_qss. The ONE set of stylesheet rules; every
--    double-brace placeholder is a colour token of the company's theme (app_theme_master
--    .thm_tokens). share/theme/plan-app-theme-template.md.
--
--    v1 = sweep step 1: the former src/shared/styles/app.qss (part A) and
--    the main window's own sheet (part B, scoped under MenuWindow because it
--    was set on MenuWindow and reached everything inside it).
--
--    Literals left as written are not the brand: dialog background, scroll
--    bars, the dark drop-down menus, and the fixed action-button colours
--    (Add green, Delete red, ...). They are still theme-master data — this
--    text is edited on the theme master screen, not in the client.
--    ═══════════════════════════════════════════════════════════════════════ */
--
-- /* ── Part A: application-wide ─────────────────────────────────────────── */
--
-- QDialog {
--     background-color: #F5F6FA;
--     font-family: "Inter", "Noto Sans", "Segoe UI";
--     font-size: 13px;
--     color: #1F2937;
-- }
--
-- QLabel[class="lblTitle"] {
--     color: {{text}};
--     font-size: 20px;
--     font-weight: 700;
-- }
--
-- QLabel[class="lblSubTitle"] {
--     color: {{text.muted}};
-- }
--
-- QTabWidget
-- {
--         border:none;
-- }
--
-- QTabWidget::pane {
--   border: none;
--   border-top: 1px solid {{border}};
--   top: -1px;
--   background: {{surface}};
-- }
--
-- QTabBar::tab {
--   background: {{surface.alt}};
--   color: {{text.muted}};
--   border: none;
--   border-bottom: 3px solid transparent;
--   padding: 6px 16px;
--   margin-right: 2px;
-- }
--
-- QTabBar::tab:selected {
--   background: {{surface}};
--   color: {{text}};
--   font-weight: 700;
--   border-bottom: 3px solid {{primary}};
-- }
--
-- QTabBar::tab:!selected:hover {
--   background: #E5E7EB;
-- }
--
--
-- QTableWidget QLineEdit {
--     background: {{table.row}};
--     border: none;
--     padding: 0px 0px;
--     margin: 0px;
--     color: #222222;
-- }
--
-- QTableWidget QLineEdit:focus {
--     background: {{table.row}};
--     border: 0px solid {{primary}};
--     outline: none;
-- }
--
-- QTableWidget QSpinBox {
--     background: {{table.row}};
--     border: none;
--     padding: 0px;
--     margin: 0px;
--     color: #222222;
-- }
--
-- QTableWidget QSpinBox:focus {
--     background: {{table.row}};
--     border: none;
--     outline: none;
-- }
--
--
-- QLineEdit,
-- QPlainTextEdit,
-- QTextEdit,
-- QSpinBox,
-- QDoubleSpinBox,
-- QDateEdit,
-- QTimeEdit,
-- QDateTimeEdit
-- {
--     background-color: {{surface}};
--     color: {{text}};
--     border: 1px solid #D1D5DB;
--     padding: 5px 7px;
--     selection-background-color: {{primary}};
--     selection-color: {{on.primary}};
-- }
--
-- QDateEdit:focus,
-- QLineEdit:focus,
-- QTextEdit:focus,
-- QPlainTextEdit:focus,
-- QComboBox:focus,
-- QSpinBox:focus,
-- QDoubleSpinBox:focus,
-- QDateEdit:focus,
-- QTimeEdit:focus,
-- QDateTimeEdit:focus
-- {
--     border: 1px solid {{primary}};
-- }
--
-- /* ── Spin, date, time and date-time fields (v19) ─────────────────────────
--    One look for every QAbstractSpinBox: QSpinBox, QDoubleSpinBox, QDateEdit,
--    QTimeEdit and QDateTimeEdit (the last three are all QDateTimeEdit, so
--    that selector reaches them). Up/down buttons stacked on the right; a
--    calendarPopup field shows one drop-down button like the combo. */
--
-- QAbstractSpinBox {
--     padding: 4px 26px 3px 7px;
-- }
--
-- QAbstractSpinBox:disabled {
--     background-color: {{surface.alt}};
--     color: #9CA3AF;
--     border: 1px solid {{border}};
-- }
--
-- QAbstractSpinBox::up-button,
-- QAbstractSpinBox::down-button {
--     subcontrol-origin: border;
--     width: 24px;
--     border-left: 1px solid {{border}};
--     background-color: transparent;
-- }
--
-- QAbstractSpinBox::up-button {
--     subcontrol-position: top right;
--     border-bottom: 1px solid {{border}};
-- }
--
-- QAbstractSpinBox::down-button {
--     subcontrol-position: bottom right;
-- }
--
-- QAbstractSpinBox::up-button:hover,
-- QAbstractSpinBox::down-button:hover {
--     background-color: {{primary.soft}};
-- }
--
-- QAbstractSpinBox::up-button:pressed,
-- QAbstractSpinBox::down-button:pressed {
--     background-color: {{primary.pressed.bg}};
-- }
--
-- QAbstractSpinBox::up-arrow {
--     image: url(:/resources/assets/icons/up_arrow.svg);
--     width: 10px;
--     height: 10px;
-- }
--
-- QAbstractSpinBox::down-arrow {
--     image: url(:/resources/assets/icons/down_arrow.svg);
--     width: 10px;
--     height: 10px;
-- }
--
-- QAbstractSpinBox::up-arrow:off,
-- QAbstractSpinBox::down-arrow:off {
--     image: none;
-- }
--
-- QDateTimeEdit[calendarPopup="true"] {
--     padding-right: 30px;
-- }
--
-- QDateTimeEdit::drop-down {
--     subcontrol-origin: border;
--     subcontrol-position: top right;
--     width: 28px;
--     border-left: 1px solid {{border}};
--     background-color: transparent;
-- }
--
-- QDateTimeEdit::drop-down:hover {
--     background-color: {{primary.soft}};
-- }
--
-- QDateTimeEdit::down-arrow {
--     image: url(:/resources/assets/icons/down_arrow.svg);
--     width: 12px;
--     height: 12px;
-- }
--
-- /* the calendar: a QDateTimeEdit popup and NexDateEdit's picker */
-- QCalendarWidget QWidget#qt_calendar_navigationbar {
--     background-color: {{primary}};
-- }
--
-- QCalendarWidget QToolButton {
--     background-color: transparent;
--     color: {{on.primary}};
--     border: none;
--     padding: 4px 8px;
--     font-weight: 600;
-- }
--
-- QCalendarWidget QToolButton:hover {
--     background-color: {{primary.hover}};
-- }
--
-- QCalendarWidget QToolButton::menu-indicator {
--     image: none;
-- }
--
-- QCalendarWidget QMenu {
--     background-color: {{surface}};
--     color: {{text}};
-- }
--
-- QCalendarWidget QSpinBox {
--     background-color: {{surface}};
--     color: {{text}};
--     border: 1px solid {{border}};
--     padding: 2px 4px;
-- }
--
-- QCalendarWidget QAbstractItemView {
--     background-color: {{surface}};
--     color: {{text}};
--     selection-background-color: {{primary}};
--     selection-color: {{on.primary}};
--     outline: 0px;
-- }
--
-- QCalendarWidget QAbstractItemView:disabled {
--     color: #9CA3AF;
-- }
--
-- QComboBox {
--     background-color: {{surface}};
--     color: {{text}};
--
--     border: 1px solid #D1D5DB;
--     padding: 5px 32px 5px 10px;
--
--
--     selection-background-color: {{primary}};
--     selection-color: {{on.primary}};
-- }
--
-- QComboBox:focus {
--     border: 1px solid {{primary}};
-- }
--
-- QComboBox:disabled {
--     background-color: {{surface.alt}};
--     color: #9CA3AF;
--     border: 1px solid {{border}};
-- }
--
-- QComboBox::drop-down {
--     subcontrol-origin: padding;
--     subcontrol-position: top right;
--
--     width: 28px;
--     border-left: 1px solid {{border}};
--     border-top-right-radius: 8px;
--     border-bottom-right-radius: 8px;
--
--     background-color: transparent;
-- }
--
-- QComboBox::down-arrow {
--     image: url(:/resources/assets/icons/down_arrow.svg);
--     width: 12px;
--     height: 12px;
-- }
--
-- /* Dropdown popup */
-- QComboBox QAbstractItemView {
--     background-color: {{surface}};
--     color: {{text}};
--
--     outline: 0px;
--
--     selection-background-color: {{primary}};
--     selection-color: {{on.primary}};
-- }
--
-- QComboBox QAbstractItemView::item {
--     min-height: 40px;
-- }
--
-- QComboBox QAbstractItemView::item:hover {
--     background-color: {{primary.soft}};
--     color: {{primary}};
-- }
--
-- QComboBox QAbstractItemView::item:selected {
--     background-color: {{primary}};
--     color: {{on.primary}};
-- }
--
--
-- /* ── Buttons: ONE system for every form (v8) ─────────────────────────────
--    standard  every QPushButton
--    primary   the form's main action — by name (btnSave, btnPost, …) or
--              nexRole="primary" for a button made in code without one
--    danger    destroys or reverses (btnDelete, btnCancelVoucher, …)
--    success   the cheque registers' Clear / Presented
--    checked   any checkable button that is on (scope switch, kind strip)
--    Screens never style a button themselves; the canvas designer, the master
--    list toolbar, chips, pagers and dialogs' message boxes keep their own. */
-- QPushButton {
--     background-color: {{surface}};
--     color: {{text}};
--     border: 1px solid #CBD2DA;
--     border-radius: 4px;
--     padding: 5px 14px;
-- }
-- QPushButton:hover,
-- QPushButton:focus {
--     background-color: {{primary.soft}};
--     border-color: {{primary.soft.border}};
--     color: {{primary}};
-- }
-- QPushButton:pressed {
--     background-color: {{primary.pressed.bg}};
--     border-color: {{primary.pressed.border}};
--     color: {{primary}};
-- }
-- QPushButton:checked {
--     background-color: {{primary}};
--     border-color: {{primary}};
--     color: {{on.primary}};
--     font-weight: bold;
-- }
-- QPushButton:disabled {
--     background-color: {{surface.alt}};
--     border-color: {{border}};
--     color: #9CA3AF;
-- }
--
-- QPushButton[nexRole="primary"],
-- QPushButton#btnSave, QPushButton#btnPost, QPushButton#pBtnSave, QPushButton#pBSave,
-- QPushButton#btnOk, QPushButton#btnPanelOk, QPushButton#btnBookSave, QPushButton#btnFilterApply,
-- QPushButton#settingsSave, QPushButton#btnDeposit, QPushButton#btnReplace {
--     background-color: {{primary}};
--     border-color: {{primary}};
--     color: {{on.primary}};
--     font-weight: bold;
-- }
-- QPushButton[nexRole="primary"]:hover, QPushButton[nexRole="primary"]:focus,
-- QPushButton#btnSave:hover, QPushButton#btnSave:focus, QPushButton#btnPost:hover, QPushButton#btnPost:focus,
-- QPushButton#pBtnSave:hover, QPushButton#pBSave:hover, QPushButton#btnOk:hover, QPushButton#btnOk:focus,
-- QPushButton#btnPanelOk:hover, QPushButton#btnPanelOk:focus,
-- QPushButton#btnBookSave:hover,
-- QPushButton#btnFilterApply:hover, QPushButton#btnFilterApply:focus,
-- QPushButton#settingsSave:hover, QPushButton#btnDeposit:hover, QPushButton#btnReplace:hover {
--     background-color: {{primary.hover}};
--     border-color: {{primary.hover}};
--     color: {{on.primary}};
-- }
-- QPushButton[nexRole="primary"]:disabled,
-- QPushButton#btnSave:disabled, QPushButton#btnPost:disabled, QPushButton#pBtnSave:disabled, QPushButton#pBSave:disabled,
-- QPushButton#btnOk:disabled, QPushButton#btnPanelOk:disabled, QPushButton#btnBookSave:disabled, QPushButton#btnFilterApply:disabled,
-- QPushButton#settingsSave:disabled, QPushButton#btnDeposit:disabled, QPushButton#btnReplace:disabled {
--     background-color: {{primary.pressed.border}};
--     border-color: {{primary.pressed.border}};
--     color: {{on.primary}};
-- }
--
-- QPushButton[nexRole="danger"],
-- QPushButton#btnDelete, QPushButton#btnDeleteDraft, QPushButton#btnDeleteRow, QPushButton#btnDeleteColumn,
-- QPushButton#pBtnDeleteColumn, QPushButton#btnCancelVoucher, QPushButton#btnCancelBill, QPushButton#btnCancelDoc,
-- QPushButton#btnUnmap, QPushButton#btnBounce, QPushButton#btnReturned {
--     color: {{danger}};
--     border-color: {{danger}};
-- }
-- QPushButton[nexRole="danger"]:hover, QPushButton[nexRole="danger"]:focus,
-- QPushButton#btnDelete:hover, QPushButton#btnDelete:focus, QPushButton#btnDeleteDraft:hover, QPushButton#btnDeleteDraft:focus,
-- QPushButton#btnDeleteRow:hover, QPushButton#btnDeleteColumn:hover, QPushButton#pBtnDeleteColumn:hover,
-- QPushButton#btnCancelVoucher:hover, QPushButton#btnCancelVoucher:focus, QPushButton#btnCancelBill:hover, QPushButton#btnCancelBill:focus,
-- QPushButton#btnCancelDoc:hover, QPushButton#btnCancelDoc:focus, QPushButton#btnUnmap:hover, QPushButton#btnUnmap:focus,
-- QPushButton#btnBounce:hover, QPushButton#btnBounce:focus, QPushButton#btnReturned:hover, QPushButton#btnReturned:focus {
--     background-color: {{danger.bg}};
--     border-color: {{danger}};
--     color: {{danger}};
-- }
-- QPushButton[nexRole="danger"]:disabled,
-- QPushButton#btnDelete:disabled, QPushButton#btnDeleteDraft:disabled, QPushButton#btnDeleteRow:disabled,
-- QPushButton#btnDeleteColumn:disabled, QPushButton#pBtnDeleteColumn:disabled, QPushButton#btnCancelVoucher:disabled,
-- QPushButton#btnCancelBill:disabled, QPushButton#btnCancelDoc:disabled, QPushButton#btnUnmap:disabled,
-- QPushButton#btnBounce:disabled, QPushButton#btnReturned:disabled {
--     background-color: {{surface.alt}};
--     border-color: {{border}};
--     color: #9CA3AF;
-- }
--
-- QDialog#ReceivedCheques QPushButton#btnClear:enabled,
-- QDialog#IssuedCheques QPushButton#btnPresented:enabled {
--     color: {{success}};
--     border-color: {{success}};
-- }
-- QDialog#ReceivedCheques QPushButton#btnClear:hover:enabled,
-- QDialog#IssuedCheques QPushButton#btnPresented:hover:enabled {
--     background-color: {{success.bg}};
-- }
--
--
-- QPushButton[class="action"] {
--     background-color: {{surface}};
--     color: {{text}};
--
--     padding: 7px 16px;
-- }
--
-- /* Hover - light maroon */
--
--
-- /* Click / Pressed - maroon */
--
--
-- /* Disabled */
--
--
-- /* ── Tables — 3.0's grid (its Maroon style_sheets row), every colour a table.* token.
--    Row numbers are drawn by NexTblHeaderView from THIS rule's colours (the table's
--    background / alternate-background / selection / color / gridline-color), so the
--    gutter alternates with its rows and marks the current row; nothing is set in code. ── */
-- QTableView {
--     background-color: {{table.row}};
--     alternate-background-color: {{table.row.alt}};
--     gridline-color: #DCDFE4;
--     border: 1px solid #CBD0D7;
--     color: {{text}};
--     selection-background-color: {{table.selected}};
--     selection-color: {{table.selected.fg}};
--     outline: 0;
-- }
--
-- QTableView::item {
--     padding: 0px 6px;
--     border: none;
-- }
--
-- QTableView::item:selected {
--     background-color: {{table.selected}};
--     color: {{table.selected.fg}};
-- }
--
-- /* the header's empty area (below the last row number, right of the last column) */
-- QHeaderView {
--     background-color: {{table.row}};
-- }
--
-- QHeaderView::section:horizontal {
--     background-color: {{table.header.bg}};
--     color: {{table.header.fg}};
--     font-weight: bold;
--     padding: 4px 6px;
--     border: 1px solid #CBD0D7;
--     border-left: none;
--     border-top: none;
-- }
--
-- QHeaderView::section:vertical {
--     width: 40px;
-- }
--
-- /* The blank area of a grid — below the last row, right of the last column, and the
--    header beside / under it — grey, as 3.0's table_bgcolor. NexTable / NexApiTableView
--    read qproperty-emptyAreaColor; rows keep their own colours. */
-- NexTable, NexApiTableView {
--     qproperty-emptyAreaColor: #E1E4E8;
-- }
--
-- NexTable QHeaderView, NexApiTableView QHeaderView {
--     background-color: #E1E4E8;
-- }
--
-- /* Top-left corner — NexTable paints it as one more header section ("#") with the
--    section:horizontal rule above; this rule is the fallback for plain QTableViews */
-- QTableCornerButton::section {
--     background-color: {{table.header.bg}};
--     color: {{table.header.fg}};
--     font-weight: bold;
--     border: 1px solid #CBD0D7;
--     border-left: none;
--     border-top: none;
-- }
--
-- /* Scrollbar */
-- QScrollBar:vertical {
--     background: {{surface}};
--     width: 10px;
--     margin: 0px;
--     border: none;
-- }
--
-- QScrollBar::handle:vertical {
--     background: #d1d5db;
--     border-radius: 5px;
--     min-height: 30px;
-- }
--
-- QScrollBar::handle:vertical:hover {
--     background: #9ca3af;
-- }
--
-- QScrollBar::add-line:vertical,
-- QScrollBar::sub-line:vertical {
--     height: 0px;
-- }
--
-- QScrollBar:horizontal {
--     background: {{surface}};
--     height: 10px;
--     margin: 0px;
--     border: none;
-- }
--
-- QScrollBar::handle:horizontal {
--     background: #d1d5db;
--     border-radius: 5px;
--     min-width: 30px;
-- }
--
-- QScrollBar::handle:horizontal:hover {
--     background: #9ca3af;
-- }
--
-- QScrollBar::add-line:horizontal,
-- QScrollBar::sub-line:horizontal {
--     width: 0px;
-- }
--
--
-- /* =========================================================
--    MASTER LIST ACTION BUTTON - COMMON STYLE
--    ========================================================= */
--
-- QToolButton[nexRole="masterActionButton"] {
--     /* icon LEFT, text RIGHT (v18): the template, not the code, picks the style */
--     qproperty-toolButtonStyle: ToolButtonTextBesideIcon;
--     qproperty-iconSize: 18px 18px;
--     min-width: 0px;
--     padding: 6px 12px;
--
--     background-color: {{surface}};
--     color: #1F2937;
--
--     border: 1px solid {{border}};
--     border-radius: 8px;
--
--     font-size: 12px;
--     font-weight: 600;
-- }
--
-- QToolButton[nexRole="masterActionButton"]:hover {
--     background-color: {{primary.softer}};
--     border: 1px solid {{primary.soft.border}};
--     color: {{primary}};
-- }
--
-- QToolButton[nexRole="masterActionButton"]:pressed {
--     background-color: {{primary.pressed.bg}};
--     border: 1px solid {{primary.pressed.border}};
-- }
--
-- QToolButton[nexRole="masterActionButton"]:disabled {
--     background-color: #F5F5F5;
--     color: #9CA3AF;
--     border: 1px solid {{border}};
-- }
--
--
-- /* =========================================================
--    FILTER - PURPLE
--    ========================================================= */
--
-- QToolButton[nexRole="masterActionButton"][nexAction="filter"] {
--     background-color: #F5F0FF;
--     color: #7C3AED;
--     border: 1px solid #DDD0FF;
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="filter"]:hover {
--     background-color: #EDE4FF;
--     border: 1px solid #C4B5FD;
--     color: #6D28D9;
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="filter"]:pressed {
--     background-color: #DDD6FE;
--     border: 1px solid #A78BFA;
--     color: #5B21B6;
-- }
--
--
-- /* =========================================================
--    ADD - GREEN
--    ========================================================= */
--
-- QToolButton[nexRole="masterActionButton"][nexAction="add"] {
--     background-color: #ECFDF3;
--     color: #15803D;
--     border: 1px solid #BBF7D0;
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="add"]:hover {
--     background-color: #DCFCE7;
--     border: 1px solid #86EFAC;
--     color: #166534;
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="add"]:pressed {
--     background-color: #BBF7D0;
--     border: 1px solid #4ADE80;
--     color: #14532D;
-- }
--
--
-- /* =========================================================
--    EDIT - BLUE
--    ========================================================= */
--
-- QToolButton[nexRole="masterActionButton"][nexAction="edit"] {
--     background-color: #EFF6FF;
--     color: #2563EB;
--     border: 1px solid #BFDBFE;
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="edit"]:hover {
--     background-color: #DBEAFE;
--     border: 1px solid #93C5FD;
--     color: #1D4ED8;
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="edit"]:pressed {
--     background-color: #BFDBFE;
--     border: 1px solid #60A5FA;
--     color: #1E40AF;
-- }
--
--
-- /* =========================================================
--    DELETE - RED
--    ========================================================= */
--
-- QToolButton[nexRole="masterActionButton"][nexAction="delete"] {
--     background-color: #FEF2F2;
--     color: #DC2626;
--     border: 1px solid #FECACA;
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="delete"]:hover {
--     background-color: #FEE2E2;
--     border: 1px solid #FCA5A5;
--     color: #B91C1C;
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="delete"]:pressed {
--     background-color: #FECACA;
--     border: 1px solid #F87171;
--     color: #991B1B;
-- }
--
--
-- /* =========================================================
--    REFRESH - SLATE
--    ========================================================= */
--
-- QToolButton[nexRole="masterActionButton"][nexAction="refresh"] {
--     background-color: #F8FAFC;
--     color: #475569;
--     border: 1px solid #CBD5E1;
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="refresh"]:hover {
--     background-color: #F1F5F9;
--     border: 1px solid #94A3B8;
--     color: #334155;
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="refresh"]:pressed {
--     background-color: #E2E8F0;
--     border: 1px solid #64748B;
--     color: #1E293B;
-- }
--
--
-- /* =========================================================
--    IMPORT DATA - INDIGO
--    ========================================================= */
--
-- QToolButton[nexRole="masterActionButton"][nexAction="import"] {
--     background-color: #EEF2FF;
--     color: #4F46E5;
--     border: 1px solid #C7D2FE;
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="import"]:hover {
--     background-color: #E0E7FF;
--     border: 1px solid #A5B4FC;
--     color: #4338CA;
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="import"]:pressed {
--     background-color: #C7D2FE;
--     border: 1px solid #818CF8;
--     color: #3730A3;
-- }
--
--
-- /* =========================================================
--    EXPORT EXCEL - GREEN
--    ========================================================= */
--
-- QToolButton[nexRole="masterActionButton"][nexAction="export"] {
--     background-color: #F0FDF4;
--     color: #15803D;
--     border: 1px solid #BBF7D0;
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="export"]:hover {
--     background-color: #DCFCE7;
--     border: 1px solid #86EFAC;
--     color: #166534;
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="export"]:pressed {
--     background-color: #BBF7D0;
--     border: 1px solid #4ADE80;
--     color: #14532D;
-- }
--
--
-- /* =========================================================
--    PRINT - DARK SLATE
--    ========================================================= */
--
-- QToolButton[nexRole="masterActionButton"][nexAction="print"] {
--     background-color: #F8FAFC;
--     color: #334155;
--     border: 1px solid #CBD5E1;
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="print"]:hover {
--     background-color: #E2E8F0;
--     border: 1px solid #94A3B8;
--     color: #1E293B;
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="print"]:pressed {
--     background-color: #CBD5E1;
--     border: 1px solid #64748B;
--     color: #0F172A;
-- }
--
--
-- /* =========================================================
--    HISTORY - TEAL
--    ========================================================= */
--
-- QToolButton[nexRole="masterActionButton"][nexAction="history"] {
--     background-color: #F0FDFA;
--     color: #0F766E;
--     border: 1px solid #99F6E4;
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="history"]:hover {
--     background-color: #CCFBF1;
--     border: 1px solid #5EEAD4;
--     color: #0F766E;
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="history"]:pressed {
--     background-color: #99F6E4;
--     border: 1px solid #2DD4BF;
--     color: #115E59;
-- }
--
--
-- /* =========================================================
--    SMS - BLUE
--    ========================================================= */
--
-- QToolButton[nexRole="masterActionButton"][nexAction="sms"] {
--     background-color: #EFF6FF;
--     color: #2563EB;
--     border: 1px solid #BFDBFE;
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="sms"]:hover {
--     background-color: #DBEAFE;
--     border: 1px solid #93C5FD;
--     color: #1D4ED8;
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="sms"]:pressed {
--     background-color: #BFDBFE;
--     border: 1px solid #60A5FA;
--     color: #1E40AF;
-- }
--
--
-- /* =========================================================
--    WHATSAPP - GREEN
--    ========================================================= */
--
-- QToolButton[nexRole="masterActionButton"][nexAction="whatsapp"] {
--     background-color: #F0FDF4;
--     color: #16A34A;
--     border: 1px solid #BBF7D0;
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="whatsapp"]:hover {
--     background-color: #DCFCE7;
--     border: 1px solid #86EFAC;
--     color: #15803D;
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="whatsapp"]:pressed {
--     background-color: #BBF7D0;
--     border: 1px solid #4ADE80;
--     color: #166534;
-- }
--
-- /* ── Part B: the main window (MenuWindow) ─────────────────────────────
--    v18 = option A "light bar" (share/theme/menu_style_diff.png), one set of
--    rules (v1–v17 carried two). Colours are TOKENS, so the bar follows each
--    company's theme: a light surface, the theme's text, its primary as the
--    accent. Module icons are tinted with primary in code
--    (MenuWindow::tintModuleIcons), re-tinted when the theme changes. */
--
-- /* Module icon colour — MenuWindow::menuIconTint (the icons are tinted in code) */
-- MenuWindow { qproperty-menuIconTint: {{primary}}; }
--
-- /* Bar */
-- MenuWindow QToolBar {
--     background-color: {{surface}};
--     border: none;
--     border-bottom: 1px solid {{border}};
--     padding: 0;
--     spacing: 0;
-- }
-- MenuWindow QMenuBar {
--     background-color: {{surface}};
--     border: none;
--     border-bottom: 1px solid {{border}};
-- }
-- MenuWindow QMenuBar::item { background: transparent; color: {{text}}; padding: 0 14px; }
-- MenuWindow QMenuBar::item:selected,
-- MenuWindow QMenuBar::item:pressed { background-color: {{primary.soft}}; color: {{primary}}; }
--
-- /* Module buttons */
-- MenuWindow QToolButton[class="menuButton"] {
--     background: transparent;
--     color: {{text}};
--     border: none;
--     border-bottom: 3px solid transparent;
--     padding: 6px 14px 4px 14px;
--     font-size: 13px;
--     font-weight: 600;
--     min-width: 64px;
-- }
-- MenuWindow QToolButton[class="menuButton"]:hover {
--     background-color: {{primary.softer}};
--     color: {{primary}};
--     border-bottom: 3px solid {{primary.soft.border}};
-- }
-- MenuWindow QToolButton[class="menuButton"]:pressed,
-- MenuWindow QToolButton[class="menuButton"][popupMode="1"]:pressed {
--     background-color: {{primary.soft}};
--     color: {{primary}};
--     border-bottom: 3px solid {{primary}};
-- }
-- MenuWindow QToolButton[class="menuButton"]::menu-indicator { image: none; width: 0; height: 0; }
--
-- /* Drop-down menus */
-- MenuWindow QMenu {
--     background-color: {{surface}};
--     color: {{text}};
--     border: 1px solid {{border}};
--     border-radius: 8px;
--     padding: 6px;
--     font-size: 13px;
-- }
-- MenuWindow QMenu::item {
--     padding: 8px 32px 8px 12px;
--     background: transparent;
--     color: {{text}};
--     border-radius: 6px;
-- }
-- MenuWindow QMenu::item:selected { background-color: {{primary.soft}}; color: {{primary}}; }
-- MenuWindow QMenu::item:disabled { color: {{text.muted}}; }
-- MenuWindow QMenu::separator { height: 1px; background: {{border}}; margin: 5px 8px; }
-- MenuWindow QMenu::right-arrow { width: 8px; height: 8px; right: 10px; image: url(:/resources/assets/icons/quick/chevron_right.svg); }
--
-- /* Brand */
-- MenuWindow QFrame#frameBrand { background-color: transparent; border: none; }
-- MenuWindow QLabel#lblLogoBox {
--     background-color: {{primary}};
--     color: {{on.primary}};
--     border-radius: 8px;
--     font-size: 20px;
--     font-weight: 800;
-- }
-- /* OLD-BUILD COMPAT (remove one version after every PC runs the new build). An old NexERP build's header
--    text (lblAppName / lblSubTitle, gone from the new menu_window.ui) on v75: v74's 2 rules, kept in
--    place, byte for byte as the live v74 template holds them (15-12, the UI-batch review's S1). */
-- MenuWindow QLabel#lblAppName{color:{{text}};font-size:23px;font-weight:800}
-- MenuWindow QLabel#lblSubTitle{color:{{text.muted}}}
--
-- /* Company / branch / year selectors */
-- /* One container, three EQUAL segments (MenuWindow::kSelectorWidth), flat combos */
-- MenuWindow QFrame#frameRightSelectors { background-color: {{surface}}; border: 1px solid {{border}}; border-radius: 10px; }
-- MenuWindow QFrame[class="selectorCard"] { background: transparent; border: none; border-radius: 0; }
-- MenuWindow QFrame#frameSelectorBranch,
-- MenuWindow QFrame#frameSelectorYear { border-left: 1px solid {{border}}; }
-- MenuWindow QLabel[class="selectorLabel"] { color: {{text.muted}}; font-size: 10px; font-weight: 700; padding-left: 6px; }
-- MenuWindow QFrame[class="selectorCard"] QComboBox { border: none; background: transparent; color: {{text}}; font-weight: 600; padding: 0 4px; }
-- MenuWindow QFrame[class="selectorCard"] QComboBox::drop-down { border: none; background: transparent; }
--
-- /* User box */
-- MenuWindow QFrame#userBox { background: transparent; border: 0px; }
-- MenuWindow QLabel#userName { color: {{text}}; font-size: 13px; font-weight: 800; }
-- /* v77 (TR-03): cut, no widget has these names at NexERP 1a9fe64: MenuWindow QLabel#userRole */
-- /* v77 (TR-03): cut, no widget has these names at NexERP 1a9fe64: MenuWindow QLabel#avatarIcon */
-- /* v77 (TR-03): cut, no widget has these names at NexERP 1a9fe64: MenuWindow QLabel#userArrow */
--
-- /* User menu v49 (2026-10-31): the main window's top-right account menu, laid out
--    as the web app's (ERP client components/layout/user-menu.tsx + erp-header.module.css).
--    Sits right after v48's "User box" rules, which stay for builds before 2026-10-31
--    (avatarIcon / userRole / userArrow); userBox and userName are restated here, and
--    the later rule wins.
--    - the pill: initials (the web's gold accent), name, chevron (MenuWindow::userChevronTint);
--      [nexTone="open"] while its panel is down
--    - UserMenuPanel: identity (initials, name, role · email, last login), My profile /
--      Change password / Keyboard shortcuts [?], Switch user / Logout, app + version foot;
--      icon colours = qproperty-iconTint / qproperty-logoutTint (tinted in code)
--    - QDialog#UserProfileDialog (My profile, read-only) and QDialog#ChangePasswordDialog
--    The Keyboard shortcuts sheet is QDialog#TxnKeysDialog (v32), unchanged. */
--
-- /* The pill */
-- MenuWindow { qproperty-userChevronTint: {{text}}; }
-- MenuWindow QFrame#userBox { background: {{surface}}; border: 1px solid {{border}}; border-radius: 20px; }
-- MenuWindow QFrame#userBox:hover { background: {{surface.alt}}; }
-- MenuWindow QFrame#userBox:focus { border-color: {{primary}}; }
-- MenuWindow QFrame#userBox[nexTone="open"] { background: {{surface.alt}}; border-color: #D4A838; }
-- MenuWindow QLabel#userAvatar { background: #D4A838; color: #4D1408; border-radius: 16px; font-size: 12px; font-weight: 800; }
-- MenuWindow QLabel#userName { color: {{text}}; background: transparent; font-size: 13px; font-weight: 700; }
-- MenuWindow QLabel#userChevron { background: transparent; }
--
-- /* The panel */
-- UserMenuPanel { background: transparent; qproperty-iconTint: {{text.muted}}; qproperty-logoutTint: {{primary}}; }
-- UserMenuPanel QFrame#userMenuCard { background: {{surface}}; border: 1px solid {{border}}; border-radius: 12px; }
-- UserMenuPanel QFrame#userMenuIdentity { background: transparent; border: none; }
-- UserMenuPanel QLabel#userMenuAvatar { background: {{primary}}; color: {{on.primary}}; border-radius: 22px; font-size: 16px; font-weight: 800; }
-- UserMenuPanel QLabel#userMenuName { color: {{text}}; background: transparent; font-size: 15px; font-weight: 700; }
-- UserMenuPanel QLabel#userMenuMeta { color: {{text.muted}}; background: transparent; font-size: 12px; }
-- UserMenuPanel QLabel#userMenuLastLogin { color: {{text.muted}}; background: transparent; font-size: 12px; padding-top: 12px; }
-- UserMenuPanel QFrame[nexRole="userMenuSection"] { background: transparent; border: none; border-top: 1px solid {{border}}; }
-- UserMenuPanel QPushButton[nexRole="userMenuItem"] { background: transparent; border: none; border-radius: 8px; padding: 0; min-height: 38px; outline: none; }
-- UserMenuPanel QPushButton[nexRole="userMenuItem"]:hover,
-- UserMenuPanel QPushButton[nexRole="userMenuItem"]:focus { background: {{surface.alt}}; border: none; }
-- UserMenuPanel QPushButton#userMenuLogout:hover,
-- UserMenuPanel QPushButton#userMenuLogout:focus { background: {{primary.softer}}; }
-- UserMenuPanel QLabel#userMenuItemIcon { background: transparent; }
-- UserMenuPanel QLabel#userMenuItemText { color: {{text}}; background: transparent; font-size: 13px; }
-- UserMenuPanel QLabel#userMenuItemText:disabled { color: {{text.muted}}; }
-- UserMenuPanel QPushButton#userMenuLogout QLabel#userMenuItemText { color: {{primary}}; font-weight: 700; }
-- UserMenuPanel QLabel#userMenuKey { color: {{text.muted}}; background: {{surface}}; border: 1px solid {{border}}; border-bottom: 2px solid {{border}}; border-radius: 5px; padding: 0 6px; min-width: 10px; font-size: 12px; font-weight: 700; }
-- UserMenuPanel QFrame#userMenuFooter { background: {{surface.alt}}; border: none; border-top: 1px solid {{border}}; border-bottom-left-radius: 12px; border-bottom-right-radius: 12px; }
-- UserMenuPanel QFrame#userMenuFooter QLabel { color: {{text.muted}}; background: transparent; font-size: 12px; }
--
-- /* My profile + Change password */
-- QDialog#UserProfileDialog, QDialog#ChangePasswordDialog { background: {{surface}}; }
-- QDialog#UserProfileDialog QLabel#accountTitle,
-- QDialog#ChangePasswordDialog QLabel#accountTitle { color: {{text}}; font-size: 16px; font-weight: bold; padding-bottom: 2px; }
-- QDialog#UserProfileDialog QLabel#accountAvatar { background: {{primary}}; color: {{on.primary}}; border-radius: 24px; font-size: 16px; font-weight: 800; }
-- QDialog#UserProfileDialog QLabel#accountName { color: {{text}}; font-size: 15px; font-weight: 700; }
-- QDialog#UserProfileDialog QLabel#accountMeta { color: {{text.muted}}; font-size: 12px; }
-- QDialog#UserProfileDialog QLabel#accountNote { color: {{text.muted}}; font-style: italic; }
-- QDialog#UserProfileDialog QFrame#accountIdentity { background: transparent; border: none; border-bottom: 1px solid {{border}}; }
-- QDialog#UserProfileDialog QLabel[nexRole="accountTerm"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#UserProfileDialog QLabel[nexRole="accountValue"] { color: {{text}}; font-weight: 600; }
-- QDialog#UserProfileDialog QLabel[nexRole="accountHint"],
-- QDialog#ChangePasswordDialog QLabel[nexRole="accountHint"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#ChangePasswordDialog QLabel[nexRole="accountLabel"] { color: {{text}}; font-weight: 600; }
-- QDialog#ChangePasswordDialog QLabel[nexRole="accountError"] { color: {{danger}}; font-size: 12px; }
--
-- /* Footer */
-- MenuWindow QFrame#footerFrame { background: {{surface}}; border-top: 1px solid {{border}}; }
-- MenuWindow QLabel[class="footerText"] { color: {{text}}; font-size: 13px; font-weight: 600; }
-- MenuWindow QLabel[class="footerValue"] { color: {{primary}}; font-size: 13px; font-weight: 700; }
-- MenuWindow QLabel[class="footerSeparator"] { color: #CBD5E1; font-size: 20px; font-weight: 300; }
-- MenuWindow QLabel#footerStatus { color: {{text}}; background: transparent; border: 0px; padding: 0px; font-size: 14px; font-weight: 700; }
-- MenuWindow QLabel#footerDot { color: #16A34A; font-size: 18px; font-weight: 900; }
--
-- /* ── Part D: screens (sweep step 3) ─────────────────────────────────────
--    Each screen's own stylesheet, scoped under its id. Order matters: A (app),
--    B (main window), D (screens), C (shared widgets) — the order Qt used to
--    apply them in by distance (a widget's own sheet beat its screen's, which
--    beat the app's). A screen opened INSIDE another (tender in a sale bill,
--    cheque books in a cheque register) comes after it. */
-- /* ReceiptEntry (receipt_entry.ui) */
-- QDialog#ReceiptEntry,
-- QWidget QDialog#ReceiptEntry,
-- QDialog#ReceiptEntry QDialog { background-color: #F4F5F7; }
-- QDialog#ReceiptEntry QLabel#lblFormTitle { font-size: 19px; font-weight: 700; color: #111827; }
-- QDialog#ReceiptEntry QLabel#lblSubtitle { font-size: 11px; color: #6B7280; }
-- QDialog#ReceiptEntry QLabel#lblStatusPill { font-size: 11px; font-weight: 700; letter-spacing: 0.5px; padding: 4px 12px; border-radius: 10px; background-color: #FEF3C7; color: #92400E; }
-- QDialog#ReceiptEntry QLabel#lblBillsHeading,
-- QDialog#ReceiptEntry QLabel#lblTendersHeading { font-size: 11px; font-weight: 700; letter-spacing: 0.6px; color: #7B1113; }
-- QDialog#ReceiptEntry QLabel[caption="true"] { font-size: 10px; font-weight: 700; color: #6B7280; letter-spacing: 0.4px; }
-- QDialog#ReceiptEntry QFrame#framePartyDetail QLabel#lblPartyHeading { color: #1E40AF; }
-- QDialog#ReceiptEntry QFrame#frameCheques QLabel#lblChequesHeading { color: #92400E; }
-- QDialog#ReceiptEntry QFrame#framePartyDetail QLabel#lblPartyAddress,
-- QDialog#ReceiptEntry QFrame#framePartyDetail QLabel#lblPartyMobile { color: #1E293B; font-weight: 600; }
-- QDialog#ReceiptEntry QFrame#frameHeader { background-color: #FFFFFF; border: 1px solid #E5E7EB; border-radius: 6px; }
-- QDialog#ReceiptEntry QFrame#framePartyDetail { background-color: #F5F8FC; border: 1px solid #C7D9EE; border-radius: 6px; }
-- QDialog#ReceiptEntry QFrame#frameLastReceipts { background-color: #FAFAFA; border: 1px solid #E5E7EB; border-radius: 6px; }
-- QDialog#ReceiptEntry QFrame#frameCheques { background-color: #FFFBEB; border: 1px solid #FCD34D; border-radius: 6px; }
-- QDialog#ReceiptEntry QFrame#frameUnusedLegacyBandStyle { background-color: #FCFCFD; border: 1px solid #E5E7EB; border-radius: 6px; }
-- QDialog#ReceiptEntry QLabel#lblPartyHeading,
-- QDialog#ReceiptEntry QLabel#lblPanelsHeading,
-- QDialog#ReceiptEntry QLabel#lblChequesHeading { font-size: 11px; font-weight: 700; letter-spacing: 0.6px; color: #7B1113; }
-- QDialog#ReceiptEntry QLabel#capGroup,
-- QDialog#ReceiptEntry QLabel#capTerms,
-- QDialog#ReceiptEntry QLabel#capTds,
-- QDialog#ReceiptEntry QLabel#capOutstanding,
-- QDialog#ReceiptEntry QLabel#capOverdue,
-- QDialog#ReceiptEntry QLabel#capCreditsHeld,
-- QDialog#ReceiptEntry QLabel#capTotalBalance,
-- QDialog#ReceiptEntry QLabel#capChequesOut,
-- QDialog#ReceiptEntry QLabel#capAfterThis,
-- QDialog#ReceiptEntry QLabel#capReceiptNo,
-- QDialog#ReceiptEntry QLabel#capDate,
-- QDialog#ReceiptEntry QLabel#capBeat,
-- QDialog#ReceiptEntry QLabel#capSalesman,
-- QDialog#ReceiptEntry QLabel#capTheirRef,
-- QDialog#ReceiptEntry QLabel#capTheirRefDate,
-- QDialog#ReceiptEntry QLabel#capOurRef,
-- QDialog#ReceiptEntry QLabel#capNarration { font-size: 9px; font-weight: 700; letter-spacing: 0.5px; color: #6B7280; }
-- QDialog#ReceiptEntry QLabel#lblPartyGroup,
-- QDialog#ReceiptEntry QLabel#lblPartyTerms,
-- QDialog#ReceiptEntry QLabel#lblPartyTds { font-size: 12px; color: #111827; }
-- QDialog#ReceiptEntry QLabel#lblPartyOutstanding,
-- QDialog#ReceiptEntry QLabel#lblPartyOverdue,
-- QDialog#ReceiptEntry QLabel#lblPartyCredits,
-- QDialog#ReceiptEntry QLabel#lblPartyTotalBalance,
-- QDialog#ReceiptEntry QLabel#lblPartyChequesOut,
-- QDialog#ReceiptEntry QLabel#lblPartyAfterThis { font-size: 13px; font-weight: 700; color: #111827; }
-- QDialog#ReceiptEntry QFrame#frameIdentity { background-color: #ECFDF5; border: 1px solid #A7F3D0; border-radius: 6px; }
-- QDialog#ReceiptEntry QLabel[figureCaption="true"] { font-size: 10px; font-weight: 700; letter-spacing: 0.7px; color: #047857; }
-- QDialog#ReceiptEntry QLabel[figureValue="true"] { font-size: 15px; font-weight: 700; color: #065F46; }
-- QDialog#ReceiptEntry QLabel#lblIdentityHint { font-size: 11px; color: #4B5563; }
--
--
-- QDialog#ReceiptEntry QLabel#lblBanner { background-color: #FEF3C7; border: 1px solid #FCD34D; border-radius: 10px; padding: 2px 10px; color: #92400E; font-size: 11px; }
-- QDialog#ReceiptEntry QLabel#lblPdcNote { font-size: 11px; color: #6B7280; }
-- QDialog#ReceiptEntry QLabel#lblBillsTotals { font-size: 11px; color: #4B5563; }
-- QDialog#ReceiptEntry QLabel#lblOtherHint { font-size: 11px; color: #6B7280; }
-- QDialog#ReceiptEntry QLabel#lblEquals { font-size: 18px; font-weight: 700; color: #065F46; }
--
-- /* PaymentEntry (payment_entry.ui) */
-- QDialog#PaymentEntry,
-- QWidget QDialog#PaymentEntry,
-- QDialog#PaymentEntry QDialog { background-color: #F4F5F7; }
-- QDialog#PaymentEntry QLabel#lblFormTitle { font-size: 19px; font-weight: 700; color: #111827; }
-- QDialog#PaymentEntry QLabel#lblSubtitle { font-size: 11px; color: #6B7280; }
-- QDialog#PaymentEntry QLabel#lblStatusPill { font-size: 11px; font-weight: 700; letter-spacing: 0.5px; padding: 4px 12px; border-radius: 10px; background-color: #FEF3C7; color: #92400E; }
-- QDialog#PaymentEntry QLabel#lblBillsHeading,
-- QDialog#PaymentEntry QLabel#lblTendersHeading { font-size: 11px; font-weight: 700; letter-spacing: 0.6px; color: #7B1113; }
-- QDialog#PaymentEntry QLabel[caption="true"] { font-size: 10px; font-weight: 700; color: #6B7280; letter-spacing: 0.4px; }
-- QDialog#PaymentEntry QFrame#framePartyDetail QLabel#lblPartyHeading { color: #1E40AF; }
-- QDialog#PaymentEntry QFrame#frameCheques QLabel#lblChequesHeading { color: #92400E; }
-- QDialog#PaymentEntry QFrame#framePartyDetail QLabel#lblPartyAddress,
-- QDialog#PaymentEntry QFrame#framePartyDetail QLabel#lblPartyMobile { color: #1E293B; font-weight: 600; }
-- QDialog#PaymentEntry QFrame#frameHeader { background-color: #FFFFFF; border: 1px solid #E5E7EB; border-radius: 6px; }
-- QDialog#PaymentEntry QFrame#framePartyDetail { background-color: #F5F8FC; border: 1px solid #C7D9EE; border-radius: 6px; }
-- QDialog#PaymentEntry QFrame#frameLastPayments { background-color: #FAFAFA; border: 1px solid #E5E7EB; border-radius: 6px; }
-- QDialog#PaymentEntry QFrame#frameCheques { background-color: #FFFBEB; border: 1px solid #FCD34D; border-radius: 6px; }
-- /* v77 (TR-03): cut, no widget has these names at NexERP 1a9fe64: QDialog#PaymentEntry QFrame#frameUnusedLegacyBandStyle */
-- QDialog#PaymentEntry QLabel#lblPartyHeading,
-- QDialog#PaymentEntry QLabel#lblPanelsHeading,
-- QDialog#PaymentEntry QLabel#lblChequesHeading { font-size: 11px; font-weight: 700; letter-spacing: 0.6px; color: #7B1113; }
-- QDialog#PaymentEntry QLabel#capGroup,
-- QDialog#PaymentEntry QLabel#capTerms,
-- QDialog#PaymentEntry QLabel#capTds,
-- QDialog#PaymentEntry QLabel#capOutstanding,
-- QDialog#PaymentEntry QLabel#capOverdue,
-- QDialog#PaymentEntry QLabel#capCreditsHeld,
-- QDialog#PaymentEntry QLabel#capTotalBalance,
-- QDialog#PaymentEntry QLabel#capChequesOut,
-- QDialog#PaymentEntry QLabel#capAfterThis,
-- QDialog#PaymentEntry QLabel#capBank,
-- QDialog#PaymentEntry QLabel#capFavouring,
-- QDialog#PaymentEntry QLabel#capPaymentNo,
-- QDialog#PaymentEntry QLabel#capDate,
-- QDialog#PaymentEntry QLabel#capSalesman,
-- QDialog#PaymentEntry QLabel#capTheirRef,
-- QDialog#PaymentEntry QLabel#capTheirRefDate,
-- QDialog#PaymentEntry QLabel#capOurRef,
-- QDialog#PaymentEntry QLabel#capNarration { font-size: 9px; font-weight: 700; letter-spacing: 0.5px; color: #6B7280; }
-- QDialog#PaymentEntry QLabel#lblPartyGroup,
-- QDialog#PaymentEntry QLabel#lblPartyTds,
-- QDialog#PaymentEntry QLabel#lblPartyBank,
-- QDialog#PaymentEntry QLabel#lblPartyFavouring { font-size: 12px; color: #111827; }
-- QDialog#PaymentEntry QLabel#lblPartyOutstanding,
-- QDialog#PaymentEntry QLabel#lblPartyOverdue,
-- QDialog#PaymentEntry QLabel#lblPartyCredits,
-- QDialog#PaymentEntry QLabel#lblPartyTotalBalance,
-- QDialog#PaymentEntry QLabel#lblPartyChequesOut,
-- QDialog#PaymentEntry QLabel#lblPartyAfterThis { font-size: 13px; font-weight: 700; color: #111827; }
-- QDialog#PaymentEntry QFrame#frameIdentity { background-color: #ECFDF5; border: 1px solid #A7F3D0; border-radius: 6px; }
-- QDialog#PaymentEntry QLabel[figureCaption="true"] { font-size: 10px; font-weight: 700; letter-spacing: 0.7px; color: #047857; }
-- QDialog#PaymentEntry QLabel[figureValue="true"] { font-size: 15px; font-weight: 700; color: #065F46; }
-- QDialog#PaymentEntry QLabel#lblIdentityHint { font-size: 11px; color: #4B5563; }
--
--
-- QDialog#PaymentEntry QLabel#lblBanner { background-color: #FEF3C7; border: 1px solid #FCD34D; border-radius: 10px; padding: 2px 10px; color: #92400E; font-size: 11px; }
-- QDialog#PaymentEntry QLabel#lblPdcNote { font-size: 11px; color: #6B7280; }
-- QDialog#PaymentEntry QLabel#lblBillsTotals { font-size: 11px; color: #4B5563; }
-- QDialog#PaymentEntry QLabel#lblOtherHint { font-size: 11px; color: #6B7280; }
-- QDialog#PaymentEntry QLabel#lblEquals { font-size: 18px; font-weight: 700; color: #065F46; }
--
-- /* OpeningBalanceEntry (opening_balance_entry.ui) */
-- QDialog#OpeningBalanceEntry,
-- QWidget QDialog#OpeningBalanceEntry,
-- QDialog#OpeningBalanceEntry QDialog { background-color: #FFFFFF; }
-- QDialog#OpeningBalanceEntry QLabel#lblFormTitle { font-size: 19px; font-weight: 700; color: #111827; }
-- QDialog#OpeningBalanceEntry QLabel#lblSubtitle { font-size: 11px; color: #6B7280; }
-- QDialog#OpeningBalanceEntry QLabel#lblStatusPill { font-size: 11px; font-weight: 700; letter-spacing: 0.5px; padding: 4px 12px; border-radius: 10px; background-color: #DCFCE7; color: #166534; }
-- QDialog#OpeningBalanceEntry QLabel#lblLedgersHeading,
-- QDialog#OpeningBalanceEntry QLabel#lblBillsHeading { font-size: 11px; font-weight: 700; letter-spacing: 0.6px; color: #7B1113; }
-- QDialog#OpeningBalanceEntry QFrame#frameTotals,
-- QDialog#OpeningBalanceEntry QFrame#frameBillBand { background-color: #ECFDF5; border: 1px solid #A7F3D0; border-radius: 6px; }
-- QDialog#OpeningBalanceEntry QLabel[figureCaption="true"] { font-size: 10px; font-weight: 700; letter-spacing: 0.7px; color: #047857; }
-- QDialog#OpeningBalanceEntry QLabel[figureValue="true"] { font-size: 16px; font-weight: 700; color: #065F46; }
-- QDialog#OpeningBalanceEntry QLabel#lblPlug,
-- QDialog#OpeningBalanceEntry QLabel#lblServerTb { font-size: 11px; color: #4B5563; }
-- QDialog#OpeningBalanceEntry QLabel#lblBanner { background-color: #FFFBEB; border: 1px solid #FDE68A; border-radius: 6px; padding: 8px 10px; color: #92400E; font-size: 11px; }
--
--
-- QDialog#OpeningBalanceEntry QLabel#lblScopeCaption { color: #4B5563; font-size: 12px; }
-- QDialog#OpeningBalanceEntry QLabel#lblHint { color: #6B7280; font-size: 11px; }
-- QDialog#OpeningBalanceEntry QComboBox { padding: 5px 8px; border: 1px solid #D1D5DB; border-radius: 6px; }
-- QDialog#OpeningBalanceEntry QLabel#lblBanner { background-color: #FEF3C7; border: 1px solid #FCD34D; border-radius: 6px; padding: 6px; color: #92400E; }
-- QDialog#OpeningBalanceEntry QLabel#lblBillParty { font-weight: 700; color: #111827; }
-- QDialog#OpeningBalanceEntry QLabel#lblPlug { color: #6B7280; }
-- QDialog#OpeningBalanceEntry QLabel#lblServerTb { color: #6B7280; }
-- QDialog#OpeningBalanceEntry QLabel#lblHint { color: #6B7280; }
--
-- /* LedgerMapEntry (ledger_map_entry.ui) */
-- QDialog#LedgerMapEntry,
-- QWidget QDialog#LedgerMapEntry,
-- QDialog#LedgerMapEntry QDialog { background-color: #FFFFFF; }
-- QDialog#LedgerMapEntry QLabel#lblFormTitle { font-size: 19px; font-weight: 700; color: #111827; }
-- QDialog#LedgerMapEntry QLabel#lblSubtitle { font-size: 11px; color: #6B7280; }
-- QDialog#LedgerMapEntry QLabel#lblStatusPill { font-size: 11px; font-weight: 700; letter-spacing: 0.5px; padding: 4px 12px; border-radius: 10px; background-color: #DCFCE7; color: #166534; }
-- QDialog#LedgerMapEntry QLabel#lblGridHeading { font-size: 11px; font-weight: 700; letter-spacing: 0.6px; color: #7B1113; }
-- QDialog#LedgerMapEntry QLabel#lblWhy { background-color: #F9FAFB; border: 1px solid #E5E7EB; border-radius: 6px; padding: 8px 10px; color: #4B5563; font-size: 11px; }
-- QDialog#LedgerMapEntry QLabel#lblBanner { background-color: #FFFBEB; border: 1px solid #FDE68A; border-radius: 6px; padding: 8px 10px; color: #92400E; font-size: 11px; }
--
--
-- QDialog#LedgerMapEntry QLabel#lblHint { color: #6B7280; font-size: 11px; }
--
-- /* VoucherRegisterEntry (voucher_register_entry.ui) */
-- QDialog#VoucherRegisterEntry,
-- QWidget QDialog#VoucherRegisterEntry,
-- QDialog#VoucherRegisterEntry QDialog { background-color: #F4F5F7; }
-- QDialog#VoucherRegisterEntry QLabel#lblTitle { font-size: 19px; font-weight: 700; color: #111827; }
-- QDialog#VoucherRegisterEntry QLabel#lblContext { font-size: 11px; color: #6B7280; }
-- QDialog#VoucherRegisterEntry QLabel#lblStatus { font-size: 11px; font-weight: 700; letter-spacing: 0.5px; padding: 4px 12px; border-radius: 10px; background-color: #FEF3C7; color: #92400E; }
-- QDialog#VoucherRegisterEntry QLabel#lblNoTypes { font-size: 13px; color: #991B1B; padding: 18px; }
-- QDialog#VoucherRegisterEntry QFrame#frameTypes,
-- QDialog#VoucherRegisterEntry QFrame#frameRules { background-color: #FFFFFF; border: 1px solid #E5E7EB; border-radius: 6px; }
--
--
-- QDialog#VoucherRegisterEntry QLabel#lblOpenedFrom { font-size: 11px; color: #6B7280; }
-- QDialog#VoucherRegisterEntry QFrame#frameRules QLabel[role="cap"] { font-size: 10px; color: #6B7280; }
-- QDialog#VoucherRegisterEntry QFrame#frameRules QLabel[role="val"] { font-size: 12px; font-weight: 600; color: #111827; }
-- QDialog#VoucherRegisterEntry QGroupBox { background-color: #FFFFFF; border: 1px solid #E5E7EB; border-radius: 6px; margin-top: 14px; padding-top: 8px; font-weight: 600; color: #374151; }
-- QDialog#VoucherRegisterEntry QGroupBox::title { subcontrol-origin: margin; left: 10px; padding: 0 4px; }
-- QDialog#VoucherRegisterEntry QLabel#lblFacts { font-size: 11px; color: #374151; }
-- QDialog#VoucherRegisterEntry QLabel#lblHint { font-size: 11px; color: #6B7280; }
-- QDialog#VoucherRegisterEntry QLabel#lblTotals { font-size: 12px; color: #374151; }
-- QDialog#VoucherRegisterEntry QLabel#lblDifference { font-size: 12px; font-weight: 700; padding: 3px 10px; border-radius: 9px; background-color: #DCFCE7; color: #166534; }
-- QDialog#VoucherRegisterEntry QLabel#lblStale { font-size: 11px; color: #92400E; }
-- QDialog#VoucherRegisterEntry QLabel#lblRuleHead { font-weight: 700; color: #111827; }
--
--
-- QDialog#VoucherRegisterEntry QLabel#lblPostDated { color:#B45309; }
--
-- /* ReceivedCheques (received_cheques.ui) */
-- QDialog#ReceivedCheques,
-- QWidget QDialog#ReceivedCheques,
-- QDialog#ReceivedCheques QDialog { background-color: #F7F8FA; }
-- QDialog#ReceivedCheques QLabel#lblFormTitle { font-size: 20px; font-weight: 800; color: #0F172A; }
-- QDialog#ReceivedCheques QLabel#lblScope { font-size: 11px; color: #64748B; }
-- QDialog#ReceivedCheques QLabel[sectionHeading="true"] { font-size: 10px; font-weight: 800; letter-spacing: 0.9px; color: #7B1113; }
-- QDialog#ReceivedCheques QFrame#frameSummary { background: transparent; border: none; }
-- QDialog#ReceivedCheques QFrame[tile="true"] { border-radius: 8px; border: 1px solid; padding: 2px; }
-- QDialog#ReceivedCheques QFrame#tileInHand { background-color: #FFFBEB; border-color: #FCD34D; }
-- QDialog#ReceivedCheques QFrame#tileWithBank { background-color: #EFF6FF; border-color: #93C5FD; }
-- QDialog#ReceivedCheques QFrame#tileBounced { background-color: #FEF2F2; border-color: #FCA5A5; }
-- QDialog#ReceivedCheques QFrame#tileCleared { background-color: #F0FDF4; border-color: #86EFAC; }
-- QDialog#ReceivedCheques QFrame#tileTotal { background-color: #1E293B; border-color: #0F172A; }
-- QDialog#ReceivedCheques QFrame#tileTotal QLabel[figureCaption="true"] { color: #94A3B8; }
-- QDialog#ReceivedCheques QFrame#tileTotal QLabel[figureValue="true"] { color: #FFFFFF; }
-- QDialog#ReceivedCheques QFrame#tileTotal QLabel[figureCount="true"] { color: #94A3B8; }
-- QDialog#ReceivedCheques QLabel[figureCaption="true"] { font-size: 10px; font-weight: 800; letter-spacing: 0.8px; }
-- QDialog#ReceivedCheques QFrame#tileInHand QLabel[figureCaption="true"] { color: #92400E; }
-- QDialog#ReceivedCheques QFrame#tileWithBank QLabel[figureCaption="true"] { color: #1E40AF; }
-- QDialog#ReceivedCheques QFrame#tileBounced QLabel[figureCaption="true"] { color: #991B1B; }
-- QDialog#ReceivedCheques QFrame#tileCleared QLabel[figureCaption="true"] { color: #166534; }
-- QDialog#ReceivedCheques QLabel[figureValue="true"] { font-size: 19px; font-weight: 800; }
-- QDialog#ReceivedCheques QFrame#tileInHand QLabel[figureValue="true"] { color: #78350F; }
-- QDialog#ReceivedCheques QFrame#tileWithBank QLabel[figureValue="true"] { color: #1E3A8A; }
-- QDialog#ReceivedCheques QFrame#tileBounced QLabel[figureValue="true"] { color: #7F1D1D; }
-- QDialog#ReceivedCheques QFrame#tileCleared QLabel[figureValue="true"] { color: #14532D; }
-- QDialog#ReceivedCheques QLabel[figureCount="true"] { font-size: 10px; color: #64748B; }
-- QDialog#ReceivedCheques QLabel#lblTie { font-size: 11px; color: #475569; }
-- QDialog#ReceivedCheques QFrame#frameFilters { background-color: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 8px; }
-- QDialog#ReceivedCheques QCheckBox { font-size: 12px; color: #334155; spacing: 6px; }
-- QDialog#ReceivedCheques QLineEdit#txtSearch { border: 1px solid #CBD5E1; border-radius: 6px; padding: 5px 8px; background: #FFFFFF; }
-- QDialog#ReceivedCheques QLineEdit#txtSearch:focus { border-color: #7B1113; }
-- QDialog#ReceivedCheques QFrame#frameRegister { background-color: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 8px; }
-- QDialog#ReceivedCheques QLabel#lblCount { font-size: 11px; color: #475569; }
-- QDialog#ReceivedCheques QFrame#frameDetail { background-color: #F1F5F9; border: 1px solid #E2E8F0; border-left: 3px solid #7B1113; border-radius: 6px; }
-- QDialog#ReceivedCheques QLabel#lblDetail { font-size: 12px; color: #1E293B; }
-- QDialog#ReceivedCheques QLabel#lblDetailChain { font-size: 11px; font-style: italic; color: #64748B; }
--
--
-- QDialog#ReceivedCheques QLabel#lblSelection { font-size: 12px; font-weight: 700; color: #0F172A; background-color: #E2E8F0; border-radius: 10px; padding: 4px 12px; }
-- QDialog#ReceivedCheques QFrame#framePanel { background-color: #FFFFFF; border: 1px solid #CBD5E1; border-top: 3px solid #7B1113; border-radius: 8px; }
-- QDialog#ReceivedCheques QLabel#lblPanelTitle { font-size: 14px; font-weight: 800; color: #0F172A; }
-- QDialog#ReceivedCheques QLabel#lblPanelWhy { font-size: 11px; font-weight: 600; color: #B91C1C; }
--
--
-- /* IssuedCheques (issued_cheques.ui) */
-- QDialog#IssuedCheques,
-- QWidget QDialog#IssuedCheques,
-- QDialog#IssuedCheques QDialog { background-color: #F7F8FA; }
-- QDialog#IssuedCheques QLabel#lblFormTitle { font-size: 20px; font-weight: 800; color: #0F172A; }
-- QDialog#IssuedCheques QLabel#lblScope { font-size: 11px; color: #64748B; }
-- QDialog#IssuedCheques QFrame#frameSummary { background: transparent; border: none; }
-- QDialog#IssuedCheques QFrame[tile="true"] { border-radius: 8px; border: 1px solid; padding: 2px; }
-- QDialog#IssuedCheques QFrame#tileOutstanding { background-color: #FFFBEB; border-color: #FCD34D; }
-- QDialog#IssuedCheques QFrame#tilePostDated { background-color: #EFF6FF; border-color: #93C5FD; }
-- QDialog#IssuedCheques QFrame#tileReturned { background-color: #FEF2F2; border-color: #FCA5A5; }
-- QDialog#IssuedCheques QFrame#tileLeaves { background-color: #F0FDF4; border-color: #86EFAC; }
-- QDialog#IssuedCheques QFrame#tileTotal { background-color: #1E293B; border-color: #0F172A; }
-- QDialog#IssuedCheques QLabel[figureCaption="true"] { font-size: 10px; font-weight: 800; letter-spacing: 0.8px; }
-- QDialog#IssuedCheques QFrame#tileOutstanding QLabel[figureCaption="true"] { color: #92400E; }
-- QDialog#IssuedCheques QFrame#tilePostDated QLabel[figureCaption="true"] { color: #1E40AF; }
-- QDialog#IssuedCheques QFrame#tileReturned QLabel[figureCaption="true"] { color: #991B1B; }
-- QDialog#IssuedCheques QFrame#tileLeaves QLabel[figureCaption="true"] { color: #166534; }
-- QDialog#IssuedCheques QFrame#tileTotal QLabel[figureCaption="true"] { color: #94A3B8; }
-- QDialog#IssuedCheques QLabel[figureValue="true"] { font-size: 19px; font-weight: 800; color: #0F172A; }
-- QDialog#IssuedCheques QFrame#tileTotal QLabel[figureValue="true"] { color: #FFFFFF; }
-- QDialog#IssuedCheques QLabel[figureCount="true"] { font-size: 10px; color: #64748B; }
-- QDialog#IssuedCheques QFrame#tileTotal QLabel[figureCount="true"] { color: #94A3B8; }
-- QDialog#IssuedCheques QFrame#frameFilters,
-- QDialog#IssuedCheques QFrame#frameRegister { background-color: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 8px; }
-- QDialog#IssuedCheques QCheckBox { font-size: 12px; color: #334155; spacing: 6px; }
-- QDialog#IssuedCheques QLineEdit#txtSearch { border: 1px solid #CBD5E1; border-radius: 6px; padding: 5px 8px; background: #FFFFFF; }
-- QDialog#IssuedCheques QLineEdit#txtSearch:focus { border-color: #7B1113; }
-- QDialog#IssuedCheques QLabel#lblCount { font-size: 11px; color: #475569; }
-- QDialog#IssuedCheques QFrame#frameDetail { background-color: #F1F5F9; border: 1px solid #E2E8F0; border-left: 3px solid #7B1113; border-radius: 6px; }
-- QDialog#IssuedCheques QLabel#lblDetail { font-size: 12px; color: #1E293B; }
-- QDialog#IssuedCheques QLabel#lblDetailChain { font-size: 11px; font-style: italic; color: #64748B; }
--
--
-- QDialog#IssuedCheques QLabel#lblSelection { font-size: 12px; font-weight: 700; color: #0F172A; background-color: #E2E8F0; border-radius: 10px; padding: 4px 12px; }
-- QDialog#IssuedCheques QLabel#lblHint { font-size: 11px; color: #64748B; }
--
-- /* ItemQtyPriceEntry (item_qty_price_entry.ui) */
-- QDialog#ItemQtyPriceEntry,
-- QWidget QDialog#ItemQtyPriceEntry,
-- QDialog#ItemQtyPriceEntry QDialog { background-color: #FBF2F2; }
-- /* ItemQtyPriceEntry: per-widget (item_qty_price_entry.ui) */
-- QDialog#ItemQtyPriceEntry QLabel#lblBarcode { font-weight:bold; }
-- QDialog#ItemQtyPriceEntry QLabel#lblItemName { font-weight:bold; }
-- /* ItemQtyPriceEntry: the promotion page's look (2026-10-22 redesign; v58 dropped the Applies-to / When / preview rules — those widgets are gone) */
-- QDialog#ItemQtyPriceEntry QFrame#ruleItem, QDialog#ItemQtyPriceEntry QFrame#ruleSlabs { color:#E5E7EB; }
-- QDialog#ItemQtyPriceEntry QLabel[cap="true"] { color:#6B7280; }
-- QDialog#ItemQtyPriceEntry QLabel#lblItemPrices { color:#374151; padding:2px 0; }
--
-- /* ItemEntry (item_entry.ui) */
-- QDialog#ItemEntry,
-- QWidget QDialog#ItemEntry,
-- QDialog#ItemEntry QDialog { background-color: #FBF2F2; }
-- /* ItemEntry: per-widget (item_entry.ui) */
-- QDialog#ItemEntry QLabel#lblBasicInfoHeading_4 { color:#2563EB; letter-spacing:0.3px; }
-- /* v78 (B1): folded into its role (roles-kit/build_batch.py): QDialog#ItemEntry QFrame#ruleBasicInfo_4 */
-- QDialog#ItemEntry QLabel#lblUnitConversionHeading_2 { color:#2563EB; letter-spacing:0.3px; }
-- /* v78 (B1): folded into its role (roles-kit/build_batch.py): QDialog#ItemEntry QFrame#ruleBasicInfo_3 */
-- QDialog#ItemEntry QLabel#lblUnitConversionHeading { color:#2563EB; letter-spacing:0.3px; }
-- /* v78 (B1): folded into its role (roles-kit/build_batch.py): QDialog#ItemEntry QFrame#ruleUnitConversion */
-- QDialog#ItemEntry QLabel#lblBasicInfoHeading_2 { color:#2563EB; letter-spacing:0.3px; }
-- /* v78 (B1): folded into its role (roles-kit/build_batch.py): QDialog#ItemEntry QFrame#ruleBasicInfo_2 */
--
-- /* StockAdjustmentEntry (stock_adjustment_entry.ui) */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StockAdjustmentEntry | QWidget QDialog#StockAdjustmentEntry | QDialog#StockAdjustmentEntry QDialog */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StockAdjustmentEntry QLabel[cap="true"] */
--
--
-- QDialog#StockAdjustmentEntry QFrame[card="true"] { background:#F8FAFC; border:1px solid #E2E8F0; border-radius:6px; }
-- QDialog#StockAdjustmentEntry QLabel[cardTitle="true"] { color:#7B1113; font-weight:bold; }
-- /* StockAdjustmentEntry: per-widget (stock_adjustment_entry.ui) */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StockAdjustmentEntry QLabel#lblFormTitle */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StockAdjustmentEntry QLabel#lblKindHint */
-- QDialog#StockAdjustmentEntry QLabel#lblScope { color:#6B7280; font-size:12px; padding-right:10px; }
-- QDialog#StockAdjustmentEntry Line#lineTitle * { color:#E5E7EB; }
-- QDialog#StockAdjustmentEntry QLineEdit#txtVoucherNo * { background:#F3F4F6; color:#6B7280; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StockAdjustmentEntry QLabel#lblKindNote */
-- QDialog#StockAdjustmentEntry QLabel#lblTotalOut { color:#B42318; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StockAdjustmentEntry QLabel#lblTotalIn */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StockAdjustmentEntry QLabel#lblTotalNet */
-- QDialog#StockAdjustmentEntry QLabel#lblAccounts { font-family:monospace; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StockAdjustmentEntry QLabel#lblAccountsNote */
-- QDialog#StockAdjustmentEntry QLabel#lblValidation { background:#FDECEC; color:#B42318; padding:8px 14px; border-radius:4px; font-weight:600; }
-- QDialog#StockAdjustmentEntry QLabel#lblHint { color:#8b1a1a; }
--
--
-- /* StockAdjustmentEntry: states set from code */
-- QDialog#StockAdjustmentEntry QLabel#lblStatus[nexTone="posted"] { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: #15803D; background: #E8F5EA; }
-- QDialog#StockAdjustmentEntry QLabel#lblStatus[nexTone="cancelled"] { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: #B42318; background: #FDE8E8; }
-- QDialog#StockAdjustmentEntry QLabel#lblStatus[nexTone="draft"] { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: #B45309; background: #FEF3E2; }
-- /* StockAdjustmentEntry v35 (2026-10-24): relayout to Opening Stock's — the audit line, the godown box (red until chosen), the button bar */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StockAdjustmentEntry QLabel#lblAudit */
-- QDialog#StockAdjustmentEntry QFrame#frameGodown { background: {{primary.soft}}; border: 1px solid {{primary.soft.border}}; border-radius: 6px; }
-- QDialog#StockAdjustmentEntry QFrame#frameGodown QLabel#lblGodown { color: {{primary}}; font-weight: bold; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StockAdjustmentEntry QFrame#frameGodown QLineEdit */
-- QDialog#StockAdjustmentEntry QFrame#frameGodown[nexTone="missing"] { background: #FEF2F2; border: 1px solid #F87171; }
-- QDialog#StockAdjustmentEntry QFrame#frameGodown[nexTone="missing"] QLabel#lblGodown { color: #B42318; }
-- QDialog#StockAdjustmentEntry QFrame#frameButtons { background:#F8FAFC; border-top:1px solid #E5E7EB; }
-- QDialog#StockAdjustmentEntry QLabel#lblRelotBalance[nexTone="good"] { background: #E8F5EA; color: #15803D; padding: 6px 12px; border-radius: 4px; font-weight: 600; }
-- QDialog#StockAdjustmentEntry QLabel#lblRelotBalance[nexTone="bad"] { background: #FDECEC; color: #B42318; padding: 6px 12px; border-radius: 4px; font-weight: 600; }
--
-- /* OpeningStockEntry (opening_stock_entry.ui) — 2026-10-02 relayout, Change Selling style */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#OpeningStockEntry | QWidget QDialog#OpeningStockEntry | QDialog#OpeningStockEntry QDialog */
-- QDialog#OpeningStockEntry QLabel[cap="true"] { color:#6B7280; }
-- QDialog#OpeningStockEntry QFrame[card="true"] { background:#F8FAFC; border:1px solid #E2E8F0; border-radius:6px; }
-- /* OpeningStockEntry: per-widget */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#OpeningStockEntry QLabel#lblFormTitle */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#OpeningStockEntry QLabel#lblScope */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#OpeningStockEntry QLabel#lblAudit */
-- QDialog#OpeningStockEntry Line#lineTitle * { color:#E5E7EB; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#OpeningStockEntry QLabel#lblGridHint */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#OpeningStockEntry QFrame#frameTotals QLabel */
-- QDialog#OpeningStockEntry QFrame#frameTotals QLabel[cap="true"] { color:#6B7280; font-weight:normal; }
-- QDialog#OpeningStockEntry QFrame#frameTotals QLabel#sepTotals1,
-- QDialog#OpeningStockEntry QFrame#frameTotals QLabel#sepTotals2,
-- QDialog#OpeningStockEntry QFrame#frameTotals QLabel#sepTotals3 { color:#CBD5E1; font-weight:normal; padding:0 6px; }
-- QDialog#OpeningStockEntry QFrame#frameTotals QLabel#lblTotalValue { color:#7B1113; font-weight:bold; font-size:14px; }
-- QDialog#OpeningStockEntry QLabel#lblHint { color:#8b1a1a; }
-- QDialog#OpeningStockEntry QFrame#frameButtons { background:#F8FAFC; border-top:1px solid #E5E7EB; }
-- /* OpeningStockEntry: states set from code — the status pill */
-- QDialog#OpeningStockEntry QLabel#lblStatus[nexTone="posted"] { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: #15803D; background: #E8F5EA; }
-- QDialog#OpeningStockEntry QLabel#lblStatus[nexTone="cancelled"] { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: #B42318; background: #FDE8E8; }
-- QDialog#OpeningStockEntry QLabel#lblStatus[nexTone="draft"] { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: #B45309; background: #FEF3E2; }
-- /* OpeningStockEntry v31 (2026-10-23): the godown box — required, so it stands out; red until chosen */
-- QDialog#OpeningStockEntry QFrame#frameGodown { background: {{primary.soft}}; border: 1px solid {{primary.soft.border}}; border-radius: 6px; }
-- QDialog#OpeningStockEntry QFrame#frameGodown QLabel#lblGodown { color: {{primary}}; font-weight: bold; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#OpeningStockEntry QFrame#frameGodown QLineEdit */
-- QDialog#OpeningStockEntry QFrame#frameGodown[nexTone="missing"] { background: #FEF2F2; border: 1px solid #F87171; }
-- QDialog#OpeningStockEntry QFrame#frameGodown[nexTone="missing"] QLabel#lblGodown { color: #B42318; }
-- /* TxnKeysDialog v32 (2026-10-23): the F1 key sheet of every txn screen — action left, key chip right */
-- /* v78 (B1): folded into its role (roles-kit/build_batch.py): QDialog#TxnKeysDialog */
-- QDialog#TxnKeysDialog QLabel#keysTitle { color: {{text}}; font-size: 16px; font-weight: bold; padding-bottom: 2px; }
-- QDialog#TxnKeysDialog QLabel#keysSection { color: {{primary}}; font-size: 11px; font-weight: bold; border-bottom: 1px solid {{border}}; padding: 6px 0 4px 0; }
-- /* v78 (B1): folded into its role (roles-kit/build_batch.py): QDialog#TxnKeysDialog QLabel#keysAction */
-- QDialog#TxnKeysDialog QLabel#keysCap { color: {{text}}; background: {{surface.alt}}; border: 1px solid {{border}}; border-bottom: 2px solid {{border}}; border-radius: 4px; padding: 2px 10px; font-weight: bold; min-width: 36px; }
-- /* PriceChangeLog v33 (2026-10-23): the Price Change Log report (menu 290, notes 144) + its two popups */
-- QDialog#PriceChangeLog,
-- QDialog#PriceLogDetail,
-- QDialog#PriceLogHistory { background-color: {{surface}}; }
-- QDialog#PriceChangeLog QLabel#lblFormTitle { font-size: 20px; font-weight: bold; color: {{text}}; }
-- QDialog#PriceChangeLog QLabel#lblScope { color: {{text.muted}}; font-size: 12px; }
-- QDialog#PriceChangeLog QLabel[cap="true"] { color: {{text.muted}}; }
-- QDialog#PriceChangeLog QFrame[card="true"] { background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#PriceChangeLog QLabel#lblGaps { font-size: 11px; font-weight: bold; padding: 3px 10px; border-radius: 10px; }
-- QDialog#PriceChangeLog QLabel#lblGaps[nexTone="ok"] { color: {{success}}; background: {{success.bg}}; }
-- QDialog#PriceChangeLog QLabel#lblGaps[nexTone="bad"] { color: {{danger}}; background: {{danger.bg}}; }
-- QDialog#PriceChangeLog QPushButton#dayChip { text-align: left; padding: 4px 12px; border: 1px solid {{border}}; border-radius: 6px; background: {{surface}}; color: {{text}}; font-size: 11px; }
-- QDialog#PriceChangeLog QPushButton#dayChip:hover { border-color: {{primary}}; background: {{primary.soft}}; }
-- QDialog#PriceChangeLog QLabel#lblTotals { color: {{text}}; font-weight: 600; }
-- QDialog#PriceChangeLog QLabel#lblHint { color: {{text.muted}}; font-size: 11px; }
-- QDialog#PriceChangeLog QFrame#frameButtons { background: {{surface.alt}}; border-top: 1px solid {{border}}; }
-- QDialog#PriceLogDetail QLabel#plTitle,
-- QDialog#PriceLogHistory QLabel#plTitle { font-size: 15px; font-weight: bold; color: {{text}}; }
-- QDialog#PriceLogDetail QLabel#plMeta,
-- QDialog#PriceLogHistory QLabel#plMeta { color: {{text.muted}}; font-size: 11px; }
-- QDialog#PriceLogDetail QLabel#plReason { color: {{warning}}; background: {{warning.bg}}; border-radius: 4px; padding: 4px 8px; font-weight: 600; }
-- QDialog#PriceLogDetail QLabel#plSame { color: {{text.muted}}; font-size: 11px; }
-- /* QuickRateDialog v33 (2026-10-23): Ctrl+R "Change Rate" popup (notes-146) */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#QuickRateDialog */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#QuickRateDialog QLabel#qrTitle */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#QuickRateDialog QLabel#qrSub */
-- QDialog#QuickRateDialog QLabel#qrSide { color: {{text}}; font-weight: 600; font-size: 11px; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#QuickRateDialog QLabel[cap="true"] */
-- QDialog#QuickRateDialog QLabel#qrLive { background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 6px; padding: 6px 10px; color: {{text}}; }
-- QDialog#QuickRateDialog QLabel#qrLive[nexTone="warn"] { background: {{warning.bg}}; color: {{warning}}; border-color: {{warning}}; }
-- QDialog#QuickRateDialog QLabel#qrSection { color: {{text}}; font-weight: bold; padding-top: 4px; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#QuickRateDialog QLabel#qrNote */
--
-- /* PhysicalStockEntry (physical_stock_entry.ui) — 2026-10-02 relayout, Change Selling style */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#PhysicalStockEntry | QWidget QDialog#PhysicalStockEntry | QDialog#PhysicalStockEntry QDialog */
-- QDialog#PhysicalStockEntry QLabel[cap="true"] { color:#6B7280; }
-- QDialog#PhysicalStockEntry QFrame[card="true"] { background:#F8FAFC; border:1px solid #E2E8F0; border-radius:6px; }
-- /* PhysicalStockEntry: per-widget */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#PhysicalStockEntry QLabel#lblFormTitle */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#PhysicalStockEntry QLabel#lblScope */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#PhysicalStockEntry QLabel#lblAudit */
-- QDialog#PhysicalStockEntry Line#lineTitle * { color:#E5E7EB; }
-- QDialog#PhysicalStockEntry QFrame#frameTotals QLabel { color:#111827; font-weight:600; }
-- QDialog#PhysicalStockEntry QFrame#frameTotals QLabel[cap="true"] { color:#6B7280; font-weight:normal; }
-- QDialog#PhysicalStockEntry QFrame#frameTotals QLabel#sepTotals1,
-- QDialog#PhysicalStockEntry QFrame#frameTotals QLabel#sepTotals2,
-- QDialog#PhysicalStockEntry QFrame#frameTotals QLabel#sepTotals3,
-- QDialog#PhysicalStockEntry QFrame#frameTotals QLabel#sepTotals4 { color:#CBD5E1; font-weight:normal; padding:0 6px; }
-- QDialog#PhysicalStockEntry QFrame#frameTotals QLabel#lblNetValue { color:#7B1113; font-weight:bold; font-size:14px; }
-- QDialog#PhysicalStockEntry QLabel#lblHint { color:#8b1a1a; }
-- QDialog#PhysicalStockEntry QFrame#frameButtons { background:#F8FAFC; border-top:1px solid #E5E7EB; }
-- /* PhysicalStockEntry: states set from code — the status pill */
-- QDialog#PhysicalStockEntry QLabel#lblStatus[nexTone="posted"] { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: #15803D; background: #E8F5EA; }
-- QDialog#PhysicalStockEntry QLabel#lblStatus[nexTone="cancelled"] { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: #B42318; background: #FDE8E8; }
-- QDialog#PhysicalStockEntry QLabel#lblStatus[nexTone="draft"] { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: #B45309; background: #FEF3E2; }
-- /* PhysicalStockEntry v34 (2026-10-24): relayout to Opening Stock's — the godown box (red until chosen), the grid hint */
-- QDialog#PhysicalStockEntry QFrame#frameGodown { background: {{primary.soft}}; border: 1px solid {{primary.soft.border}}; border-radius: 6px; }
-- QDialog#PhysicalStockEntry QFrame#frameGodown QLabel#lblGodown { color: {{primary}}; font-weight: bold; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#PhysicalStockEntry QFrame#frameGodown QLineEdit */
-- QDialog#PhysicalStockEntry QFrame#frameGodown[nexTone="missing"] { background: #FEF2F2; border: 1px solid #F87171; }
-- QDialog#PhysicalStockEntry QFrame#frameGodown[nexTone="missing"] QLabel#lblGodown { color: #B42318; }
--
-- /* ChangeSellingPriceEntry (change_selling_price_entry.ui) */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#ChangeSellingPriceEntry | QWidget QDialog#ChangeSellingPriceEntry | QDialog#ChangeSellingPriceEntry QDialog */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#ChangeSellingPriceEntry QLabel[cap="true"] */
--
--
-- QDialog#ChangeSellingPriceEntry QFrame[card="true"] { background:#F8FAFC; border:1px solid #E2E8F0; border-radius:6px; }
-- /* ChangeSellingPriceEntry: per-widget (change_selling_price_entry.ui) */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#ChangeSellingPriceEntry QLabel#lblFormTitle */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#ChangeSellingPriceEntry QLabel#lblSubtitle */
-- QDialog#ChangeSellingPriceEntry QLabel#lblChangedChip { background:#FEF3C7; color:#B45309; font-weight:bold; font-size:11px; padding:3px 12px; border-radius:10px; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#ChangeSellingPriceEntry QLabel#lblRowTitle */
-- QDialog#ChangeSellingPriceEntry QLabel#lblHint { color:#8b1a1a; }
-- QDialog#ChangeSellingPriceEntry QFrame#frameButtons { background:#F8FAFC; border-top:1px solid #E5E7EB; }
-- /* ChangeSellingPriceEntry: states set from code */
-- QDialog#ChangeSellingPriceEntry QLabel#chipNew { background: #e8f5ea; color: #15803d; font-weight: bold; font-size: 11px; padding: 2px 10px; border-radius: 9px; }
--
-- /* PromotionSchemeEntry (promotion_scheme_entry.ui) */
-- QDialog#PromotionSchemeEntry,
-- QWidget QDialog#PromotionSchemeEntry,
-- QDialog#PromotionSchemeEntry QDialog { background-color: #FBF2F2; }
-- /* PromotionSchemeEntry: per-widget (promotion_scheme_entry.ui) */
-- QDialog#PromotionSchemeEntry QScrollArea#scrollScheme,
-- QDialog#PromotionSchemeEntry QScrollArea#scrollScheme QScrollArea { border: none; background: transparent; }
-- QDialog#PromotionSchemeEntry QLabel#lblIdentityHeading { color:#2563EB; font-weight:bold; letter-spacing:0.3px; }
-- QDialog#PromotionSchemeEntry QFrame#ruleIdentity,
-- QDialog#PromotionSchemeEntry QFrame#ruleIdentity * { color:#E5E7EB; }
-- QDialog#PromotionSchemeEntry QLabel#lblOfferHeading { color:#2563EB; font-weight:bold; letter-spacing:0.3px; }
-- QDialog#PromotionSchemeEntry QFrame#ruleOffer,
-- QDialog#PromotionSchemeEntry QFrame#ruleOffer * { color:#E5E7EB; }
-- QDialog#PromotionSchemeEntry QLabel#lblWhereHeading { color:#2563EB; font-weight:bold; letter-spacing:0.3px; }
-- QDialog#PromotionSchemeEntry QFrame#ruleWhere,
-- QDialog#PromotionSchemeEntry QFrame#ruleWhere * { color:#E5E7EB; }
-- QDialog#PromotionSchemeEntry QLabel#lblWhenHeading { color:#2563EB; font-weight:bold; letter-spacing:0.3px; }
-- QDialog#PromotionSchemeEntry QFrame#ruleWhen,
-- QDialog#PromotionSchemeEntry QFrame#ruleWhen * { color:#E5E7EB; }
-- QDialog#PromotionSchemeEntry QLabel#lblCapsHeading { color:#2563EB; font-weight:bold; letter-spacing:0.3px; }
-- QDialog#PromotionSchemeEntry QFrame#ruleCaps,
-- QDialog#PromotionSchemeEntry QFrame#ruleCaps * { color:#E5E7EB; }
-- QDialog#PromotionSchemeEntry QLabel#lblBranchesHeading { color:#2563EB; font-weight:bold; letter-spacing:0.3px; }
-- QDialog#PromotionSchemeEntry QFrame#ruleBranches,
-- QDialog#PromotionSchemeEntry QFrame#ruleBranches * { color:#E5E7EB; }
-- QDialog#PromotionSchemeEntry QLabel#lblHelptblBranches { color:#4B5563; background:#F9FAFB; border:1px solid #E5E7EB; border-radius:4px; padding:8px; }
-- QDialog#PromotionSchemeEntry QLabel#lblPartiesHeading { color:#2563EB; font-weight:bold; letter-spacing:0.3px; }
-- QDialog#PromotionSchemeEntry QFrame#ruleParties,
-- QDialog#PromotionSchemeEntry QFrame#ruleParties * { color:#E5E7EB; }
-- QDialog#PromotionSchemeEntry QLabel#lblHelptblParties { color:#4B5563; background:#F9FAFB; border:1px solid #E5E7EB; border-radius:4px; padding:8px; }
-- QDialog#PromotionSchemeEntry QLabel#lblItemScopeHeading { color:#2563EB; font-weight:bold; letter-spacing:0.3px; }
-- QDialog#PromotionSchemeEntry QFrame#ruleItemScope,
-- QDialog#PromotionSchemeEntry QFrame#ruleItemScope * { color:#E5E7EB; }
-- QDialog#PromotionSchemeEntry QLabel#lblHelptblItems { color:#4B5563; background:#F9FAFB; border:1px solid #E5E7EB; border-radius:4px; padding:8px; }
-- QDialog#PromotionSchemeEntry QLabel#lblBandsHeading { color:#2563EB; font-weight:bold; letter-spacing:0.3px; }
-- QDialog#PromotionSchemeEntry QFrame#ruleBands,
-- QDialog#PromotionSchemeEntry QFrame#ruleBands * { color:#E5E7EB; }
-- QDialog#PromotionSchemeEntry QLabel#lblHelptblSlabs { color:#4B5563; background:#F9FAFB; border:1px solid #E5E7EB; border-radius:4px; padding:8px; }
--
-- /* QuotationEntry (quotation_entry.ui): the Sales Bill look. Title, company line, audit, pill and quick buttons take
--    the shared roles (formTitle, noteText, hintText, statusPill, iconTool). */
-- QDialog#QuotationEntry{background-color:{{surface}}}
-- QDialog#QuotationEntry QGroupBox { border-radius: 8px; padding: 5px; }
-- QDialog#QuotationEntry QGroupBox::title { subcontrol-origin: margin; subcontrol-position: top left; left: 10px; padding: 0 4px; color: #2563EB; font-weight: bold; letter-spacing: 0.3px; }
-- QDialog#QuotationEntry QLabel#lblTotalMargin { padding-right:10px; }
-- QDialog#QuotationEntry QLabel#lblTotalSavings { padding-left:10px; }
-- QDialog#QuotationEntry QLabel#lblContext{color:{{text.muted}};font-size:12px}
-- QDialog#QuotationEntry QFrame#frameQuick QToolButton[nexRole="iconTool"]{padding:2px}
-- QDialog#QuotationEntry QFrame#frame QLabel{color:{{text.muted}};font-size:12px;font-weight:normal}
-- QDialog#QuotationEntry QFrame#frame QLineEdit{padding:2px 7px}
-- QDialog#QuotationEntry QFrame#frame QComboBox{padding:2px 28px 2px 8px}
-- QDialog#QuotationEntry QFrame#frame QLineEdit:disabled{background-color:{{surface.alt}};color:{{text}}}
-- QDialog#QuotationEntry QFrame#frameTicks QCheckBox{color:{{text}}}
-- QDialog#QuotationEntry QLineEdit#txtQuoteRefno,
-- QDialog#QuotationEntry QLineEdit#txtQuoteRefno * { font-weight:bold; }
-- QDialog#QuotationEntry NexDoubleEdit#edtTotal,
-- QDialog#QuotationEntry NexDoubleEdit#edtTotal * { background:transparent; border:none; font-weight:bold; }
--
-- /* v81: the old SaleBillEntry section (39 rules, v80 stored lines 478-516) is replaced by the Sales Bill v7 block, before Part R below (build-v81/README-v81.md). */
--
-- /* SaleOrderEntry (sale_order_entry.ui) */
-- QDialog#SaleOrderEntry,
-- QWidget QDialog#SaleOrderEntry,
-- QDialog#SaleOrderEntry QDialog { background-color: #FBF2F2; }
-- QDialog#SaleOrderEntry QGroupBox { border-radius: 8px; padding: 5px; }
-- QDialog#SaleOrderEntry QGroupBox::title { subcontrol-origin: margin; subcontrol-position: top left; left: 10px; padding: 0 4px; color: #2563EB; font-weight: bold; letter-spacing: 0.3px; }
-- /* SaleOrderEntry: per-widget (sale_order_entry.ui) */
-- QDialog#SaleOrderEntry QLineEdit#txtOrderRefno,
-- QDialog#SaleOrderEntry QLineEdit#txtOrderRefno * { font-weight:bold; }
-- QDialog#SaleOrderEntry QLabel#lblTotalMargin { padding-right:10px; }
-- QDialog#SaleOrderEntry QLabel#lblTotalSavings { padding-left:10px; }
-- /* SaleOrderEntry: states set from code */
-- QDialog#SaleOrderEntry QLineEdit#valCrOverdue[nexTone="danger"] { color: #c01c28; font-weight: bold; }
-- QDialog#SaleOrderEntry QLineEdit#valCrAvailable[nexTone="danger"] { color: #c01c28; font-weight: bold; }
-- QDialog#SaleOrderEntry QLineEdit#valCrPending[nexTone="danger"] { color: #c01c28; font-weight: bold; }
-- QDialog#SaleOrderEntry QLineEdit#valCrLimit[nexTone="danger"] { color: #c01c28; font-weight: bold; }
--
-- /* ═══ v61 (2026-11-10): Sales Order entry (menu 11) — was the draft block-sales-order-1110.qss, placed at the END of
--        the QDialog#SaleOrderEntry block, after its "SaleOrderEntry: states set from code" lines (later rules win).
--        Plan sales/plan-sales-order-qt-2026-11-10.md items 2 · 4 · 8 · 10, + the two hold buttons of item 12 in the
--        quick bar (the frameQuick rules). Code: NexERP main src/modules/sales/saleorder/ (qt-screen, 11-10, round 2:
--        the PARTIAL / CLOSED / EXPIRED pills and 2b). Tokens only, no colour literals.
--
--    DELETED in v61 (dead in v60 — their widgets changed or are gone, NexERP main 11-10):
--      v60 :1712       QLabel#lblFormTitle  (font:25px; padding:5px — item 2: the title's left padding was the cause)
--      v60 :1713       QLabel#lblStatus     (font:25px; color:red — now a pill)
--      v60 :1714-1716  QLabel#lblFulfilStatus · QLabel#lblSource · QLabel#lblAudit   (restated below)
--      v60 :1717-1719  the three QFrame#frameQuick QToolButton rules                (restated below)
--      v60 :1722       QLabel#lblStockInfo  (moved under the items grid — restated in 2b)
--      v60 :1723 :1734 QLabel#lblCrStatus (both rules) · v60 :1730 QLineEdit#valCrOverdueDays[nexTone="danger"]
--                      (widgets removed, item 4)
--      v60 :1724-1725  NexDoubleEdit#edtTotal + "#edtTotal *"   (widget removed, item 10)
--    NOT TAKEN from the draft: its QGroupBox#grpCredit valCrPending / valCrAvailable [nexTone="danger"] rule. It repeats
--      v60 :1731-1732 above (bold, #c01c28; {{danger}} is #C01C28 in all three themes, BLUE, MAROON and YELLOW), which
--      stay. ═══ */
--
-- /* 1. the title band (items 2 + 8): Purchase Entry's — title / company line / quick bar on the left; created ·
--       modified over the status pill on the right. No left padding on the title. */
-- QDialog#SaleOrderEntry QLabel#lblFormTitle { font-size: 20px; font-weight: bold; color: {{text}}; padding: 0px; }
-- QDialog#SaleOrderEntry QLabel#lblSubtitle { color: {{text.muted}}; font-size: 12px; padding: 0px; }
-- QDialog#SaleOrderEntry QLabel#lblAudit { color: {{text.muted}}; font-size: 11px; padding: 0px; }
-- QDialog#SaleOrderEntry QLabel#lblStatus { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: {{warning}}; background: {{warning.bg}}; }
-- QDialog#SaleOrderEntry QLabel#lblStatus[nexTone="confirmed"] { color: {{primary}}; background: {{primary.soft}}; }
-- QDialog#SaleOrderEntry QLabel#lblStatus[nexTone="completed"] { color: {{success}}; background: {{success.bg}}; }
-- QDialog#SaleOrderEntry QLabel#lblStatus[nexTone="cancelled"] { color: {{danger}}; background: {{danger.bg}}; }
-- /*    the other statuses ck_so_status allows (review R12, round 2): PARTIAL = part billed (the GRN's part-billed tone),
--       CLOSED = closed short, done with (neutral), EXPIRED = lapsed before it was billed (the attention tone) */
-- QDialog#SaleOrderEntry QLabel#lblStatus[nexTone="partial"] { color: {{info}}; background: {{info.bg}}; }
-- QDialog#SaleOrderEntry QLabel#lblStatus[nexTone="closed"] { color: {{text.muted}}; background: {{surface.alt}}; border: 1px solid {{border}}; padding: 2px 11px; }
-- QDialog#SaleOrderEntry QLabel#lblStatus[nexTone="expired"] { color: {{danger}}; background: {{warning.bg}}; }
-- QDialog#SaleOrderEntry QLabel#lblFulfilStatus { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: {{info}}; background: {{info.bg}}; }
-- QDialog#SaleOrderEntry QLabel#lblSource { font-size: 11px; font-weight: bold; padding: 2px 10px; border-radius: 10px; color: {{warning}}; background: {{surface}}; border: 1px solid {{warning}}; }
-- QDialog#SaleOrderEntry QFrame#frameQuick QToolButton { border: 1px solid {{border}}; border-radius: 6px; padding: 2px; background: {{surface}}; }
-- QDialog#SaleOrderEntry QFrame#frameQuick QToolButton:hover { background: {{surface.alt}}; }
-- QDialog#SaleOrderEntry QFrame#frameQuick QToolButton:disabled { background: {{surface.alt}}; border: 1px solid {{surface.alt}}; }
--
-- /* 2. the credit panel (item 4): the Sale Bill's three two-value rows — red only for a breached limit / an overdue
--       bill (v60's valCrAvailable / valCrPending rules above, kept), green for what the party holds with us
--       (advances, credit notes) */
-- QDialog#SaleOrderEntry QGroupBox#grpCredit QLineEdit#valAdvances[nexTone="success"],
-- QDialog#SaleOrderEntry QGroupBox#grpCredit QLineEdit#valCreditNotes[nexTone="success"] { color: {{success}}; font-weight: bold; }
--
-- /* 2b. the line hint under the items grid (round 2, U3): the current line's stock, or "Back-order: …" — one muted
--        line. Replaces v60's "QLabel#lblStockInfo { color:#666; font-size:11px; }" (deleted above). */
-- QDialog#SaleOrderEntry QLabel#lblStockInfo { color: {{text.muted}}; font-size: 11px; padding: 2px 4px; }
--
-- /* 3. the totals frame (item 10): Purchase Entry's — the order total big on the left, advance / balance under it,
--       the breakdown in labelled pairs on the right; the same height as the charges grid beside it */
-- QDialog#SaleOrderEntry QFrame#frameTotals { background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#SaleOrderEntry QFrame#frameTotals QLabel { background: transparent; }
-- QDialog#SaleOrderEntry QFrame#frameTotals QLabel[nexRole="totalCap"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#SaleOrderEntry QFrame#frameTotals QLabel#lblNetCap { font-weight: bold; letter-spacing: 1px; }
-- QDialog#SaleOrderEntry QFrame#frameTotals QLabel[nexRole="netValue"] { color: {{text}}; font-size: 20px; font-weight: bold; }
-- QDialog#SaleOrderEntry QFrame#frameTotals QLabel[nexRole="totalValue"] { color: {{text}}; }
-- QDialog#SaleOrderEntry QFrame#frameTotals QLabel#valBalanceDue { font-weight: bold; }
-- QDialog#SaleOrderEntry QFrame#frameTotals QFrame#totalsRule { color: {{border}}; }
--
-- /* ═══ v62 (2026-11-11): Sales Order entry (menu 11) — two drafts, placed at the END of the QDialog#SaleOrderEntry
--        block, after v61's "1. / 2. / 2b. / 3." rules (later rules win). No v61 line deleted.
--        a. section 7 of the draft block-sales-order-desk-1110.qss (the order desk, menu 299 — its other sections are
--           at the END of the template): the DELIVERY HOLD · reason chip in the title band, beside the status pill
--           (desk plan F37). Its violet has no token and is a literal, as on the desk.
--        b. the draft block-sales-order-entry-1111.qss, as it was (header below). ═══ */
--
-- /* a. the DELIVERY HOLD · reason chip in the title band (plan F37), beside the status pill */
-- QDialog#SaleOrderEntry QLabel#lblDeliveryHold { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px;
--     color: #6D28D9; background: #EDE9FE; }
--
-- /* b. Sales Order entry (menu 11) — the 10 changes of 2026-11-10 (plan sales/plan-sales-order-entry-changes-2026-11-10.md,
--        mockup sales/sales_order_entry_changes_ui_mockup.png; qt-screen 2026-11-11).
--    Code: NexERP main src/modules/sales/saleorder/sale_order_entry.{ui,cpp}. Tokens only, no colour literals.
--
--    1. The PENDING ORDERS panel in the bottom band (plan E10): QGroupBox#grpPendingOrders between the charges grid and the
--       totals, a heading row (QLabel#lblPendingTitle "PENDING ORDERS · <customer>", QLabel#lblPendingCount "3 lines on
--       2 orders") over the list (NexApiTableView#tblPendingOrders, grid 205). The SO's group boxes carry no title, so the
--       heading is a label. The rows whose item is on this order too are the view's CHECKED rows — the existing
--       table.checked token, no rule here. The Status cell is NexGridCellDelegate's badge (TxnBadgePalette), no rule here.
--    2. The stock hint's back-order tone (plan E9c): QLabel#lblStockInfo gets nexTone="warning" while the line's qty is
--       more than its godown's stock ("Stock: 3 BAG in Coimbatore · Back-order: 7 of 10 not in stock · F12 = …").
--    3. Shut fields look shut (the user, 2026-11-11; fix round): a disabled line edit or combo on this screen — the bill-to
--       Name / Address / Place / Phone / GSTIN and the POS State Code a named customer shuts (plan E11), Customer / Beat on
--       a locked import, the Order No, every field of a read-only order — takes the grey fill and grey text of the
--       mockup's Place / Phone / GSTIN / POS boxes. The NexDropdownSingle fields (POS, Customer, Beat …) are reached
--       through their inner QLineEdit. Date fields are QAbstractSpinBox, grey already (Part A). No group frames.
--       Scoped to QDialog#SaleOrderEntry: no other screen changes. ═══ */
--
-- /* 1. the pending-orders panel */
-- QDialog#SaleOrderEntry QGroupBox#grpPendingOrders { background: {{surface}}; border: 1px solid {{primary}}; border-radius: 8px; padding: 2px; margin-top: 0px; }
-- QDialog#SaleOrderEntry QGroupBox#grpPendingOrders QLabel#lblPendingTitle { color: {{primary}}; font-weight: bold; letter-spacing: 0.3px; background: transparent; }
-- QDialog#SaleOrderEntry QGroupBox#grpPendingOrders QLabel#lblPendingCount { color: {{text.muted}}; font-size: 11px; background: transparent; }
--
-- /* 2. the line hint under the items grid: the back-order line (v61 2b keeps the muted look otherwise) */
-- QDialog#SaleOrderEntry QLabel#lblStockInfo[nexTone="warning"] { color: {{warning}}; font-weight: bold; }
--
-- /* 3. shut fields look shut (E11 bill-to + POS, a locked import, Order No, a read-only order) */
-- QDialog#SaleOrderEntry QLineEdit:disabled,
-- QDialog#SaleOrderEntry QComboBox:disabled { background-color: {{surface.alt}}; color: {{text.muted}}; border: 1px solid {{border}}; }
--
-- /* LoyaltySchemeEntry (no dialog-level sheet) */
-- /* LoyaltySchemeEntry: per-widget (loyalty_scheme_entry.ui) */
-- QDialog#LoyaltySchemeEntry QLabel#lblTitle { font-size:16px; font-weight:700; }
-- QDialog#LoyaltySchemeEntry QLabel#lblSubTitle { color:#6B7280; }
-- QDialog#LoyaltySchemeEntry QScrollArea#scrollScheme,
-- QDialog#LoyaltySchemeEntry QScrollArea#scrollScheme QScrollArea { border: none; background: transparent; }
-- QDialog#LoyaltySchemeEntry QLabel#lblHdr0laytabScheme { color:#2563EB; font-weight:bold; letter-spacing:0.3px; }
-- QDialog#LoyaltySchemeEntry QFrame#ruleHdr0laytabScheme,
-- QDialog#LoyaltySchemeEntry QFrame#ruleHdr0laytabScheme * { color:#E5E7EB; }
-- QDialog#LoyaltySchemeEntry QLabel#lblHdr3laytabScheme { color:#2563EB; font-weight:bold; letter-spacing:0.3px; }
-- QDialog#LoyaltySchemeEntry QFrame#ruleHdr3laytabScheme,
-- QDialog#LoyaltySchemeEntry QFrame#ruleHdr3laytabScheme * { color:#E5E7EB; }
-- QDialog#LoyaltySchemeEntry QLabel#lblHdr8laytabScheme { color:#2563EB; font-weight:bold; letter-spacing:0.3px; }
-- QDialog#LoyaltySchemeEntry QFrame#ruleHdr8laytabScheme,
-- QDialog#LoyaltySchemeEntry QFrame#ruleHdr8laytabScheme * { color:#E5E7EB; }
-- QDialog#LoyaltySchemeEntry QLabel#lblHdr13laytabScheme { color:#2563EB; font-weight:bold; letter-spacing:0.3px; }
-- QDialog#LoyaltySchemeEntry QFrame#ruleHdr13laytabScheme,
-- QDialog#LoyaltySchemeEntry QFrame#ruleHdr13laytabScheme * { color:#E5E7EB; }
-- QDialog#LoyaltySchemeEntry QLabel#lblHdr0laytabExpiry { color:#2563EB; font-weight:bold; letter-spacing:0.3px; }
-- QDialog#LoyaltySchemeEntry QFrame#ruleHdr0laytabExpiry,
-- QDialog#LoyaltySchemeEntry QFrame#ruleHdr0laytabExpiry * { color:#E5E7EB; }
-- QDialog#LoyaltySchemeEntry QLabel#lblCaptblBranches { color:#7B1113; font-weight:700; padding-top:6px; }
-- QDialog#LoyaltySchemeEntry QLabel#lblHelptabBranches { color:#4B5563; background:#F9FAFB; border:1px solid #E5E7EB; border-radius:4px; padding:8px; }
-- QDialog#LoyaltySchemeEntry QLabel#lblCaptblParties { color:#7B1113; font-weight:700; padding-top:6px; }
-- QDialog#LoyaltySchemeEntry QLabel#lblHelptabCustomers { color:#4B5563; background:#F9FAFB; border:1px solid #E5E7EB; border-radius:4px; padding:8px; }
-- QDialog#LoyaltySchemeEntry QLabel#lblCaptblItems { color:#7B1113; font-weight:700; padding-top:6px; }
-- QDialog#LoyaltySchemeEntry QLabel#lblHelptabItems { color:#4B5563; background:#F9FAFB; border:1px solid #E5E7EB; border-radius:4px; padding:8px; }
-- QDialog#LoyaltySchemeEntry QLabel#lblCaptblSlabs { color:#7B1113; font-weight:700; padding-top:6px; }
-- QDialog#LoyaltySchemeEntry QLabel#lblHelptabSlabs { color:#4B5563; background:#F9FAFB; border:1px solid #E5E7EB; border-radius:4px; padding:8px; }
-- QDialog#LoyaltySchemeEntry QLabel#lblCaptblGifts { color:#7B1113; font-weight:700; padding-top:6px; }
-- QDialog#LoyaltySchemeEntry QLabel#lblHelptabGifts { color:#4B5563; background:#F9FAFB; border:1px solid #E5E7EB; border-radius:4px; padding:8px; }
--
-- /* ChequeBooksScreen (cheque_books_screen.ui) */
-- QDialog#ChequeBooksScreen,
-- QWidget QDialog#ChequeBooksScreen,
-- QDialog#ChequeBooksScreen QDialog { background-color: #F4F5F7; }
-- QDialog#ChequeBooksScreen QLabel#lblTitle { font-size: 16pt; font-weight: 700; color: #111827; }
--
-- /* SaleBillTender (sale_bill_tender.ui) */
-- QDialog#SaleBillTender,
-- QWidget QDialog#SaleBillTender,
-- QDialog#SaleBillTender QDialog { background-color: #FBF2F2; }
-- QDialog#SaleBillTender QGroupBox { border-radius: 8px; padding: 5px; }
-- QDialog#SaleBillTender QGroupBox::title { subcontrol-origin: margin; subcontrol-position: top left; left: 10px; padding: 0 4px; color: #2563EB; font-weight: bold; }
-- /* SaleBillTender: per-widget (sale_bill_tender.ui) */
-- QDialog#SaleBillTender QLabel#lblHint { color:#666; font-size:11px; }
-- QDialog#SaleBillTender QLabel#lblLastTender { color:#666; font-size:11px; }
-- QDialog#SaleBillTender QLabel#lblTenderBar { background:#fafafa; color:#8b1a1a; font-weight:700; font-size:12px; padding:6px; border-top-left-radius:8px; border-top-right-radius:8px; }
-- QDialog#SaleBillTender QTableWidget#tableTender,
-- QDialog#SaleBillTender QTableWidget#tableTender QTableWidget { font: 12pt; }
-- QDialog#SaleBillTender QTableWidget#tableTender QHeaderView::section:vertical { width: 118px; }
-- QDialog#SaleBillTender QTableWidget#tableTender QLineEdit { border:none; }
-- QDialog#SaleBillTender QTableWidget#tableTender,
-- QDialog#SaleBillTender QTableWidget#tableTender QTableView { border:1px solid lightgray;gridline-color: gray; }
-- QDialog#SaleBillTender NexDoubleEdit#lEBalance,
-- QDialog#SaleBillTender NexDoubleEdit#lEBalance * { font: 16pt; padding:0.2em; font-weight:bold; color:white; background:#A9A9A9; }
-- /* SaleBillTender: states set from code */
-- QDialog#SaleBillTender NexDoubleEdit#lETotal { font: 12pt; padding: 2px 6px; font-weight: bold; color: white; border-radius: 3px; background: #1E88E5; }
-- QDialog#SaleBillTender NexDoubleEdit#lEServiceCharge { font: 12pt; padding: 2px 6px; font-weight: bold; color: white; border-radius: 3px; background: #FB8C00; }
-- QDialog#SaleBillTender NexDoubleEdit#lETender { font: 12pt; padding: 2px 6px; font-weight: bold; color: white; border-radius: 3px; background: #43A047; }
-- QDialog#SaleBillTender NexDoubleEdit#lEAdjusted { font: 12pt; padding: 2px 6px; font-weight: bold; color: white; border-radius: 3px; background: #8E24AA; }
-- QDialog#SaleBillTender NexDoubleEdit#lEBalance[nexTone="settled"] { font: 12pt; padding: 2px 6px; font-weight: bold; color: white; border-radius: 3px; background: #A9A9A9; }
-- QDialog#SaleBillTender NexDoubleEdit#lEBalance[nexTone="shortAdvance"] { font: 12pt; padding: 2px 6px; font-weight: bold; color: white; border-radius: 3px; background: #FB8C00; }
-- QDialog#SaleBillTender NexDoubleEdit#lEBalance[nexTone="short"] { font: 12pt; padding: 2px 6px; font-weight: bold; color: white; border-radius: 3px; background: #FF4500; }
-- QDialog#SaleBillTender NexDoubleEdit#lEBalance[nexTone="refund"] { font: 12pt; padding: 2px 6px; font-weight: bold; color: white; border-radius: 3px; background: #006400; }
-- QDialog#SaleBillTender QLabel#lblTcWarn { color: #b35900; font-size: 11px; }
-- QDialog#SaleBillTender QLabel#lblCashLimit[nexTone="ok"] { color: #666; padding: 2px; }
-- QDialog#SaleBillTender QLabel#lblCashLimit[nexTone="breached"] { color: #c01c28; font-weight: bold; padding: 2px; }
--
-- /* ── Accounts: states set from code (NexStyle tones) ─────────────────── */
-- QDialog#PaymentEntry QLabel#lblStatusPill[nexTone="draft"] { background-color: #FEF3C7; color: #92400E; }
-- QDialog#PaymentEntry QLabel#lblStatusPill[nexTone="posted"] { background-color: #DCFCE7; color: #166534; }
-- QDialog#PaymentEntry QLabel#lblStatusPill[nexTone="cancelled"] { background-color: #FEE2E2; color: #991B1B; }
-- QDialog#PaymentEntry QFrame#frameIdentity[nexTone="good"] { background-color: #ECFDF5; border: 1px solid #A7F3D0; border-radius: 6px; }
-- QDialog#PaymentEntry QFrame#frameIdentity[nexTone="bad"] { background-color: #FEF2F2; border: 1px solid #FECACA; border-radius: 6px; }
-- QDialog#PaymentEntry QLabel#lblDifference[nexTone="good"] { font-size: 15px; font-weight: 700; color: #065F46; }
-- QDialog#PaymentEntry QLabel#lblDifference[nexTone="bad"] { font-size: 15px; font-weight: 700; color: #991B1B; }
-- QDialog#PaymentEntry QLabel#lblPartyOverdue[nexTone="danger"] { color: #B91C1C; }
-- QDialog#PaymentEntry QLabel#lblPartyCredits[nexTone="success"] { color: #15803D; }
-- QDialog#PaymentEntry QLabel#lblPartyAfterThis[nexTone="info"] { color: #1D4ED8; }
-- QDialog#ReceiptEntry QLabel#lblStatusPill[nexTone="draft"] { background-color: #FEF3C7; color: #92400E; }
-- QDialog#ReceiptEntry QLabel#lblStatusPill[nexTone="posted"] { background-color: #DCFCE7; color: #166534; }
-- QDialog#ReceiptEntry QLabel#lblStatusPill[nexTone="cancelled"] { background-color: #FEE2E2; color: #991B1B; }
-- QDialog#ReceiptEntry QFrame#frameIdentity[nexTone="good"] { background-color: #ECFDF5; border: 1px solid #A7F3D0; border-radius: 6px; }
-- QDialog#ReceiptEntry QFrame#frameIdentity[nexTone="bad"] { background-color: #FEF2F2; border: 1px solid #FECACA; border-radius: 6px; }
-- QDialog#ReceiptEntry QLabel#lblDifference[nexTone="good"] { font-size: 15px; font-weight: 700; color: #065F46; }
-- QDialog#ReceiptEntry QLabel#lblDifference[nexTone="bad"] { font-size: 15px; font-weight: 700; color: #991B1B; }
-- QDialog#ReceiptEntry QLabel#lblPartyOverdue[nexTone="danger"] { color: #B91C1C; }
-- QDialog#ReceiptEntry QLabel#lblPartyCredits[nexTone="success"] { color: #15803D; }
-- QDialog#ReceiptEntry QLabel#lblPartyAfterThis[nexTone="info"] { color: #1D4ED8; }
-- QDialog#PaymentEntry QLabel#lblPartyTds[nexTone="danger"] { color: #B91C1C; }
-- QDialog#PaymentEntry QLabel#lblPartyTds[nexTone="warning"] { color: #B45309; }
-- QDialog#OpeningBalanceEntry QLabel#lblServerTb[nexTone="warning"] { color: #92400E; }
-- QDialog#OpeningBalanceEntry QFrame#frameTotals[nexTone="good"], QDialog#OpeningBalanceEntry QFrame#frameBillBand[nexTone="good"], QDialog#OpeningBalanceEntry QFrame[nexBand="good"] { background-color: #ECFDF5; border: 1px solid #A7F3D0; border-radius: 6px; }
-- QDialog#OpeningBalanceEntry QFrame#frameTotals[nexTone="bad"], QDialog#OpeningBalanceEntry QFrame#frameBillBand[nexTone="bad"], QDialog#OpeningBalanceEntry QFrame[nexBand="bad"] { background-color: #FEF2F2; border: 1px solid #FECACA; border-radius: 6px; }
-- QDialog#OpeningBalanceEntry QLabel[nexBand="good"][figureCaption="true"] { color: #047857; }
-- QDialog#OpeningBalanceEntry QLabel[nexBand="good"][figureValue="true"] { color: #065F46; }
-- QDialog#OpeningBalanceEntry QLabel[nexBand="bad"][figureCaption="true"] { color: #B91C1C; }
-- QDialog#OpeningBalanceEntry QLabel[nexBand="bad"][figureValue="true"] { color: #991B1B; }
-- QDialog#OpeningBalanceEntry QLabel#lblStatusPill[nexTone="good"] { background-color: #DCFCE7; color: #166534; font-size: 11px; font-weight: 700; padding: 4px 12px; border-radius: 10px; }
-- QDialog#OpeningBalanceEntry QLabel#lblStatusPill[nexTone="bad"] { background-color: #FEE2E2; color: #991B1B; font-size: 11px; font-weight: 700; padding: 4px 12px; border-radius: 10px; }
-- QDialog#LedgerMapEntry QLabel#lblStatusPill[nexTone="good"] { background-color: #DCFCE7; color: #166534; }
-- QDialog#LedgerMapEntry QLabel#lblStatusPill[nexTone="bad"] { background-color: #FEE2E2; color: #991B1B; }
-- QDialog#VoucherRegisterEntry QLabel#lblTotals[nexTone="stale"] { color: #9CA3AF; }
-- QDialog#VoucherRegisterEntry QLabel#lblDifference[nexTone="good"] { background-color: #DCFCE7; color: #166534; }
-- QDialog#VoucherRegisterEntry QLabel#lblDifference[nexTone="bad"] { background-color: #FEE2E2; color: #991B1B; }
-- QDialog#VoucherRegisterEntry QLabel#lblStatus[nexTone="draft"] { background-color: #FEF3C7; color: #92400E; }
-- QDialog#VoucherRegisterEntry QLabel#lblStatus[nexTone="posted"] { background-color: #DCFCE7; color: #166534; }
-- QDialog#VoucherRegisterEntry QLabel#lblStatus[nexTone="cancelled"] { background-color: #F3F4F6; color: #374151; }
-- QDialog#ReceivedCheques QLabel#lblSelection[nexTone="warning"] { color: #92400E; font-weight: 700; }
-- QDialog#IssuedCheques QLabel#lblSelection[nexTone="warning"] { color: #92400E; font-weight: 700; }
--
-- /* Accounts dialogs built in code */
-- QLabel#lblBookFigures { color: #334155; font-weight: 600; }
-- QLabel#lblActionNote { color: #475569; font-size: 11px; }
-- QLabel#lblActionError { color: #B91C1C; font-weight: 600; }
-- QLabel#lblBeneficiaryNote { color: #6B7280; font-size: 11px; }
-- QLabel#lblPdcNotice { background-color: #FEF3C7; border: 1px solid #FCD34D; border-radius: 6px; padding: 8px; color: #92400E; font-size: 11px; }
-- QLabel#lblChequeLeaf { color: #1D4ED8; }
-- QLabel#lblNoChequeBook { background-color: #FEF2F2; border: 1px solid #FECACA; border-radius: 6px; padding: 8px; color: #991B1B; font-size: 11px; }
-- QLabel#lblExceptionsHint { color: #6B7280; }
-- QLabel#lblInstrumentHint { color: #6B7280; }
-- QLabel#lblInstrumentAmount { color: #374151; }
-- QLabel#lblInstrumentPdc { background: #FDF3E3; color: #B45309; border: 1px solid #B45309; border-radius: 5px; padding: 6px; }
-- QLabel#lblInstrumentError { color: #B91C1C; }
-- QLabel#lblBillwiseTotals { color: #374151; }
--
-- /* Sales dialogs built in code */
-- QLabel#lblSourcesStatus { color: #666; }
-- QLabel#lblRetenderHead { font-weight: bold; }
-- QLabel#lblRetenderStatus { color: #c01c28; }
-- QLabel#lblRetenderNewSum[nexTone="good"] { color: #1a7f37; font-weight: bold; }
-- QLabel#lblRetenderNewSum[nexTone="bad"] { color: #c01c28; font-weight: bold; }
--
-- /* Inventory dialogs built in code */
-- /* v78 (B1): folded into its role (roles-kit/build_batch.py): QLabel#lblLedgerGridSummary */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QLabel#lblPickTitle */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QLabel#lblPickSub */
-- QLabel#lblPickNote { color: #555; }
--
-- QLabel[nexRole="dlgTitle"] { font-size: 18px; font-weight: bold; color: {{text}}; } /* v77 (TR-02): the colour is now its token, the same value in every theme */
-- QLabel[nexRole="dlgMuted"] { color: {{text.muted}}; } /* v77 (TR-02): the colour is now its token, the same value in every theme */
--
--
-- QLabel#lblBucketNote { background: #FEF6E7; color: #92400E; padding: 8px 12px; border-radius: 4px; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QLabel#lblBelowCostTitle */
--
-- /* NexComboEntry: per-widget (nex_combo_entry.ui) */
-- QDialog#NexComboEntry QLabel#label_3 { font: italic; }
-- QDialog#NexComboEntry QLabel#label_2 { font: italic; }
-- QDialog#NexComboEntry QLabel#lblCompletion { font: italic; }
-- QDialog#NexComboEntry QCheckBox#chkWidth,
-- QDialog#NexComboEntry QCheckBox#chkWidth * { font: italic; }
-- QDialog#NexComboEntry QCheckBox#chkHeader,
-- QDialog#NexComboEntry QCheckBox#chkHeader * { font: italic; }
--
-- /* GridMasterEntry: per-widget (grid_master_entry.ui) */
--
--
-- QDialog#GridMasterEntry QFrame#fGridDetail { background-color:skyblue; }
--
-- /* GridMasterSetting: per-widget (grid_master_setting.ui) */
-- QDialog#GridMasterSetting QTableWidget#tableColumns,
-- QDialog#GridMasterSetting QTableWidget#tableColumns QTableWidget { background:white; }
--
-- /* PrintAssignments: per-widget (print_assignments.ui) */
-- QDialog#PrintAssignments QLabel#lblTitle { font:20px; font-weight:bold; color:#111827; padding:2px 6px; }
-- QDialog#PrintAssignments QLabel#lblSubtitle { color:#6B7280; }
-- QDialog#PrintAssignments QLabel#lblMatrixNote { color:#6B7280; }
-- QDialog#PrintAssignments QLabel#lblRowsNote { color:#6B7280; }
-- QDialog#PrintAssignments QLabel#lblProblem { background-color:#FEF2F2; border:1px solid #FECACA; border-radius:6px; padding:8px; color:#991B1B; }
-- QDialog#PrintAssignments QLabel#lblFootNote { color:#6B7280; }
--
-- /* PrintDesigner: per-widget (print_designer.ui) */
-- QDialog#PrintDesigner QLabel#lblTitle { font:20px; font-weight:bold; color:#111827; padding:2px 6px; }
-- QDialog#PrintDesigner QLabel#chipWorking { font-size:11px; font-weight:bold; padding:3px 9px; border-radius:9px; color:#B45309; background:#FDF0DA; }
-- QDialog#PrintDesigner QLabel#chipPublished { font-size:11px; font-weight:bold; padding:3px 9px; border-radius:9px; color:#15803D; background:#D6F0E0; }
-- QDialog#PrintDesigner QLabel#chipFork { font-size:11px; font-weight:bold; padding:3px 9px; border-radius:9px; color:#6B7280; background:#EDF0F4; }
-- QDialog#PrintDesigner QPushButton#btnUsedBy,
-- QDialog#PrintDesigner QPushButton#btnUsedBy QPushButton { font-size:11px; font-weight:bold; padding:3px 9px; border-radius:9px; color:#1D4ED8; background:#DCE7FE; border:none; }
-- QDialog#PrintDesigner QLabel#lblIdentity { font-weight:bold; color:#7B1113; }
-- QDialog#PrintDesigner QLineEdit#edClonedFrom,
-- QDialog#PrintDesigner QLineEdit#edClonedFrom * { background:#F3F4F6; color:#6B7280; }
-- QDialog#PrintDesigner QLabel#lblPage { font-weight:bold; color:#6D28D9; }
-- QDialog#PrintDesigner QLabel#lblRail { font-weight:bold; color:#6D28D9; }
-- QDialog#PrintDesigner QLabel#lblCanvasNote { color:#6B7280; }
-- QDialog#PrintDesigner QPlainTextEdit#edBody,
-- QDialog#PrintDesigner QPlainTextEdit#edBody * { font-family:'DejaVu Sans Mono',monospace; font-size:12px; }
-- QDialog#PrintDesigner QPlainTextEdit#edDsSql,
-- QDialog#PrintDesigner QPlainTextEdit#edDsSql * { font-family:'DejaVu Sans Mono',monospace; font-size:12px; }
-- QDialog#PrintDesigner QLabel#lblPrompts { font-weight:bold; color:#6D28D9; }
-- QDialog#PrintDesigner QLabel#lblPromptFindings { color:#9F1239; font-size:11px; }
-- QDialog#PrintDesigner QLabel#lblContext { background:#F4F8F5; color:#374151; padding:6px 10px; border-radius:4px; font-family:'DejaVu Sans Mono',monospace; font-size:11px; }
-- QDialog#PrintDesigner QLabel#lblReadOnlyNote { background:#FDECEF; color:#9F1239; padding:6px 10px; border-radius:4px; }
--
--
-- /* NexTableMasterEntry: per-widget (nex_table_master_entry.ui) */
--
--
-- QDialog#NexTableMasterEntry QFrame#fGridDetail { background-color:skyblue; }
--
-- /* NexTableSetting: per-widget (nex_table_setting.ui) */
-- QDialog#NexTableSetting QLabel#lblHint { color:#5c5c5c; }
-- QDialog#NexTableSetting NexColumnOrderTable#tableColumns,
-- QDialog#NexTableSetting NexColumnOrderTable#tableColumns QTableWidget { background:white; }
--
-- /* MenuWidgetEntry: per-widget (menu_widget_entry.ui) */
-- QDialog#MenuWidgetEntry QLabel#visibleHint { color:#6b7280;font-size:12px; }
-- QDialog#MenuWidgetEntry QLabel#fieldsHint { color:#6b7280;font-size:12px; }
--
-- /* ── Admin + printing (sweep step 6) ────────────────────────────────── */
-- /* Canvas window (was kStyle) */
-- QDialog#canvasWindow { background:#f0f0f0; color:#1b1b1b; }
-- QDialog#canvasWindow QWidget { font-size:11px; }
-- QDialog#canvasWindow QMenuBar { min-height:0px; max-height:1000px; padding:0px 2px; spacing:0px; border:none; border-bottom:1px solid #c8c8c8; background:#f0f0f0; }
-- QDialog#canvasWindow QMenuBar::item { height:20px; color:#1b1b1b; font-size:11px; margin:0px; border:none; padding:3px 8px; background:transparent; }
-- QDialog#canvasWindow QMenuBar::item:selected { border:none; background:#e4e4e4; color:#1b1b1b; }
-- QDialog#canvasWindow QMenuBar::item:pressed { border:none; background:#8b1d1d; color:#fff; }
-- QDialog#canvasWindow QMenu { background:#fafafa; color:#1b1b1b; border:1px solid #a0a0a0; border-radius:0px; padding:2px; font-size:11px; }
-- QDialog#canvasWindow QMenu::item { padding:3px 24px 3px 22px; color:#1b1b1b; background:transparent; border:none; }
-- QDialog#canvasWindow QMenu::item:selected { background:#8b1d1d; color:#fff; }
-- QDialog#canvasWindow QMenu::item:disabled { color:#9a9a9a; background:transparent; }
-- QDialog#canvasWindow QMenu::separator { height:1px; background:#d4d4d4; margin:2px 4px; }
-- QDialog#canvasWindow QMenu::indicator { width:12px; height:12px; left:6px; }
-- QDialog#canvasWindow QWidget#topBar { background:#f0f0f0; border-bottom:1px solid #c8c8c8; min-height:28px; max-height:28px; }
-- QDialog#canvasWindow QWidget#toolStrip { background:#f0f0f0; border-bottom:1px solid #a0a0a0; min-height:36px; max-height:36px; }
-- QDialog#canvasWindow QLabel#toolLabel { color:#5f5f5f; padding:0 4px 0 2px; }
-- QDialog#canvasWindow QFrame#toolDivider { color:#d4d4d4; }
-- QDialog#canvasWindow QToolButton#toolButton { min-width:22px; min-height:22px; max-height:22px; padding:0 4px; border:1px solid transparent; background:transparent; color:#1b1b1b; }
-- QDialog#canvasWindow QWidget#toolStrip QToolButton#toolButton { min-width:30px; min-height:30px; max-height:30px; padding:0 6px; font-family:'IBM Plex Mono','DejaVu Sans Mono',monospace; font-size:17px; }
-- QDialog#canvasWindow QWidget#toolStrip QToolButton#toolButtonWord { min-width:30px; min-height:30px; max-height:30px; padding:0 6px; border:1px solid transparent; background:transparent; color:#1b1b1b; font-size:12px; font-weight:600; }
-- QDialog#canvasWindow QToolButton#toolButton:hover,
-- QDialog#canvasWindow QToolButton#toolButtonWord:hover { border-color:#c8c8c8; background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #ffffff, stop:1 #e6e6e6); }
-- QDialog#canvasWindow QToolButton#toolButton:pressed,
-- QDialog#canvasWindow QToolButton#toolButtonWord:pressed { border-color:#a0a0a0; background:#dcdcdc; }
-- QDialog#canvasWindow QToolButton#toolButton:checked,
-- QDialog#canvasWindow QToolButton#toolButtonWord:checked { border-color:#a0a0a0; background:rgba(139,29,29,0.14); }
-- QDialog#canvasWindow QToolButton#toolButton:disabled,
-- QDialog#canvasWindow QToolButton#toolButtonWord:disabled { color:#9a9a9a; }
-- QDialog#canvasWindow QToolButton#toolButton::menu-indicator { image:none; width:0px; }
-- QDialog#canvasWindow QWidget#toolStrip QComboBox { min-height:22px; max-height:24px; border:1px solid #c8c8c8; background:#fff; padding:0 2px; }
-- QDialog#canvasWindow QLineEdit#nameInput { min-height:20px; max-height:20px; padding:0 4px; border:1px solid transparent; background:transparent; font-weight:600; }
-- QDialog#canvasWindow QLineEdit#nameInput:hover { border-color:#c8c8c8; background:#fff; }
-- QDialog#canvasWindow QLabel#metaLine { color:#5f5f5f; }
-- QDialog#canvasWindow QLabel#badge { min-height:15px; max-height:15px; padding:0 4px; border:1px solid #c8c8c8; background:#e4e4e4; color:#5f5f5f; font-size:9px; font-weight:700; }
-- QDialog#canvasWindow QLabel#badgeSystem { min-height:15px; max-height:15px; padding:0 4px; border:1px solid #b58585; background:#f6e9e9; color:#8b1d1d; font-size:9px; font-weight:700; }
-- QDialog#canvasWindow QLabel#badgeDirty { min-height:15px; max-height:15px; padding:0 4px; border:1px solid #b58585; background:#e4e4e4; color:#8b1d1d; font-size:9px; font-weight:700; }
-- QDialog#canvasWindow QPushButton#buttonPrimary { min-width:72px; min-height:20px; max-height:22px; padding:0 10px; border:1px solid #6d1616; background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #a02525, stop:1 #7c1717); color:#fff; }
-- QDialog#canvasWindow QPushButton#buttonPrimary:disabled { border-color:#a0a0a0; background:#e4e4e4; color:#9a9a9a; }
-- QDialog#canvasWindow QPushButton#button { min-width:72px; min-height:20px; max-height:22px; padding:0 10px; border:1px solid #a0a0a0; background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #fdfdfd, stop:1 #e8e8e8); color:#1b1b1b; }
-- QDialog#canvasWindow QPushButton#button:hover { background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #ffffff, stop:1 #dcdcdc); }
-- QDialog#canvasWindow QPushButton#button:disabled { color:#9a9a9a; background:#e4e4e4; }
-- QDialog#canvasWindow QTabWidget::pane { border:1px solid #c8c8c8; background:#fff; top:-1px; }
-- QDialog#canvasWindow QTabBar::tab { padding:3px 10px; border:1px solid #c8c8c8; border-bottom:0; background:#e4e4e4; color:#5f5f5f; }
-- QDialog#canvasWindow QTabBar::tab:selected { background:#fff; color:#1b1b1b; font-weight:600; }
-- QDialog#canvasWindow QTreeWidget { background:#fff; border:0; }
-- QDialog#canvasWindow QTreeWidget::item { height:20px; }
-- QDialog#canvasWindow QTreeWidget::item:selected { background:#8b1d1d; color:#fff; }
-- QDialog#canvasWindow QWidget#bindRow,
-- QDialog#canvasWindow QWidget#searchRow { background:#f0f0f0; }
-- QDialog#canvasWindow QWidget#statusBar { background:#f0f0f0; border-top:1px solid #a0a0a0; color:#5f5f5f; min-height:22px; max-height:22px; }
-- QDialog#canvasWindow QLabel#statusCell,
-- QDialog#canvasWindow QLabel#statusStrong { padding:0 8px; border:1px solid; border-color:#c8c8c8 #ffffff #ffffff #c8c8c8; background:rgba(255,255,255,0.5); color:#5f5f5f; }
-- QDialog#canvasWindow QLabel#statusStrong { color:#1b1b1b; }
-- QDialog#canvasWindow QToolButton#statusButton { padding:0 8px; border:1px solid transparent; background:transparent; }
-- QDialog#canvasWindow QToolButton#statusButton:hover { border-color:#c8c8c8; background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #ffffff, stop:1 #e6e6e6); }
-- QDialog#canvasWindow QGraphicsView { background:#6e7377; border:0; }
-- QDialog#canvasWindow QWidget#rulerCorner { background:#e4e4e4; }
-- QDialog#canvasWindow QLabel#statusCell[nexTone="dirty"] { color:#8a6100; }
-- /* Canvas properties panel (its own sheet) */
-- QDialog#canvasWindow QScrollArea#canvasProperties QWidget#propPanel { background:#ffffff; }
-- QDialog#canvasWindow QScrollArea#canvasProperties QLabel#panelHead { background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #f6f6f6, stop:1 #e2e2e2); border-bottom:1px solid #c8c8c8; padding:0 6px; min-height:20px; max-height:20px; font-size:10px; font-weight:700; color:#5f5f5f; }
-- QDialog#canvasWindow QScrollArea#canvasProperties QPushButton#sectionHead { text-align:left; padding:0 6px; border:0; border-bottom:1px solid #c8c8c8; background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #f2f2f2, stop:1 #e2e2e2); font-weight:700; color:#1b1b1b; min-height:20px; max-height:20px; }
-- QDialog#canvasWindow QScrollArea#canvasProperties QWidget#propRow { background:#ffffff; border-bottom:1px solid #ececec; }
-- QDialog#canvasWindow QScrollArea#canvasProperties QWidget#propRowAlt { background:#fafafa; border-bottom:1px solid #ececec; }
-- QDialog#canvasWindow QScrollArea#canvasProperties QLabel#propName { color:#1b1b1b; padding:0 6px; border-right:1px solid #c8c8c8; }
-- QDialog#canvasWindow QScrollArea#canvasProperties QLabel#propNameWide { color:#5f5f5f; font-size:10px; padding:0; }
-- QDialog#canvasWindow QScrollArea#canvasProperties QLineEdit,
-- QDialog#canvasWindow QScrollArea#canvasProperties QComboBox { min-height:18px; max-height:18px; padding:0 3px; border:1px solid transparent; background:transparent; }
-- QDialog#canvasWindow QScrollArea#canvasProperties QLineEdit:hover,
-- QDialog#canvasWindow QScrollArea#canvasProperties QComboBox:hover { border-color:#c8c8c8; background:#fff; }
-- QDialog#canvasWindow QScrollArea#canvasProperties QLineEdit:focus,
-- QDialog#canvasWindow QScrollArea#canvasProperties QComboBox:focus { border-color:#8b1d1d; background:#fff; }
-- QDialog#canvasWindow QScrollArea#canvasProperties QWidget#propRowWideBox QLineEdit,
-- QDialog#canvasWindow QScrollArea#canvasProperties QWidget#propRowWideBox QComboBox { border-color:#c8c8c8; background:#fff; }
-- QDialog#canvasWindow QScrollArea#canvasProperties QLineEdit[mono="true"] { font-family:'IBM Plex Mono','DejaVu Sans Mono',monospace; font-size:10px; }
-- QDialog#canvasWindow QScrollArea#canvasProperties QLineEdit[mixed="true"],
-- QDialog#canvasWindow QScrollArea#canvasProperties QComboBox[mixed="true"] { border:1px dashed #c8c8c8; color:#5f5f5f; }
-- QDialog#canvasWindow QScrollArea#canvasProperties QPlainTextEdit { min-height:40px; padding:2px 3px; border:1px solid #c8c8c8; background:#fff; font-family:'IBM Plex Mono','DejaVu Sans Mono',monospace; font-size:10px; }
-- QDialog#canvasWindow QScrollArea#canvasProperties QPlainTextEdit:focus { border-color:#8b1d1d; }
-- QDialog#canvasWindow QScrollArea#canvasProperties QPushButton#fxButton { min-width:20px; max-width:20px; min-height:20px; max-height:20px; padding:0; border:1px solid #a0a0a0; background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #fdfdfd, stop:1 #e8e8e8); font-family:'IBM Plex Mono','DejaVu Sans Mono',monospace; font-style:italic; font-size:10px; }
-- QDialog#canvasWindow QScrollArea#canvasProperties QPushButton#fxButton:hover { background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #ffffff, stop:1 #dcdcdc); }
-- QDialog#canvasWindow QScrollArea#canvasProperties QToolButton#toggle { min-width:22px; min-height:20px; max-height:20px; padding:0 4px; border:1px solid transparent; background:transparent; font-family:'IBM Plex Mono','DejaVu Sans Mono',monospace; font-size:12px; }
-- QDialog#canvasWindow QScrollArea#canvasProperties QToolButton#toggle:hover { border-color:#c8c8c8; background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #ffffff, stop:1 #e6e6e6); }
-- QDialog#canvasWindow QScrollArea#canvasProperties QToolButton#toggle:checked { border-color:#a0a0a0; background:rgba(139,29,29,0.14); }
-- QDialog#canvasWindow QScrollArea#canvasProperties QToolButton#preset { min-height:20px; padding:0 4px; border:1px solid transparent; background:transparent; }
-- QDialog#canvasWindow QScrollArea#canvasProperties QToolButton#preset:hover { border-color:#c8c8c8; background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #ffffff, stop:1 #e6e6e6); }
-- QDialog#canvasWindow QScrollArea#canvasProperties QToolButton#swatch { min-width:20px; max-width:20px; min-height:18px; max-height:18px; border:1px solid #c8c8c8; }
-- QDialog#canvasWindow QScrollArea#canvasProperties QLabel#panelNote { color:#5f5f5f; font-size:10px; padding:3px 6px; }
-- QDialog#canvasWindow QScrollArea#canvasProperties QLabel#issueLine { color:#8b1d1d; padding:3px 6px; }
-- QDialog#canvasWindow QScrollArea#canvasProperties QLabel#emptyPanel { color:#5f5f5f; padding:8px; }
-- QDialog#canvasWindow QScrollArea#canvasProperties QWidget#axisLevel { border-left:2px solid #c8c8c8; margin-left:8px; }
-- /* Canvas problems panel */
-- QDialog#canvasWindow QFrame#problemsPanel { background:#fafafa; border:1px solid #a0a0a0; }
-- QDialog#canvasWindow QFrame#problemsPanel QWidget#panelHead { background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #f2f2f2, stop:1 #e2e2e2); border-bottom:1px solid #c8c8c8; }
-- QDialog#canvasWindow QFrame#problemsPanel QLabel#panelHeadTitle { font-size:10px; font-weight:700; color:#1b1b1b; }
-- QDialog#canvasWindow QFrame#problemsPanel QToolButton { border:0; background:transparent; }
-- QDialog#canvasWindow QFrame#problemsPanel QListWidget { background:#fff; border:0; font-size:11px; }
-- QDialog#canvasWindow QFrame#problemsPanel QListWidget::item { padding:3px 6px; border-bottom:1px solid #ececec; color:#1b1b1b; }
-- QDialog#canvasWindow QFrame#problemsPanel QListWidget::item:hover { background:#e4e4e4; }
-- QDialog#canvasWindow QFrame#problemsPanel QListWidget::item:selected { background:#e4e4e4; color:#1b1b1b; }
-- /* Canvas keyboard shortcuts dialog */
-- QDialog#canvasShortcuts,
-- QWidget QDialog#canvasShortcuts,
-- QDialog#canvasShortcuts QDialog { background:#fafafa; }
-- QDialog#canvasShortcuts QLabel#group { font-size:10px; font-weight:700; color:#5f5f5f; padding-top:6px; }
-- QDialog#canvasShortcuts QLabel#keys { font-family:'IBM Plex Mono','DejaVu Sans Mono',monospace; font-size:10px; border:1px solid #c8c8c8; background:#fff; padding:0 4px; }
-- /* Designer preview dialog */
-- QDialog#designerPreview,
-- QWidget QDialog#designerPreview,
-- QDialog#designerPreview QDialog { background:#fafafa; }
-- QDialog#designerPreview QWidget#dialogHead { background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #f6f6f6, stop:1 #e2e2e2); border-bottom:1px solid #c8c8c8; }
-- QDialog#designerPreview QLabel#dialogTitle { font-weight:700; }
-- QDialog#designerPreview QLabel#badge { min-height:15px; max-height:15px; padding:0 4px; border:1px solid #c8c8c8; background:#e4e4e4; color:#5f5f5f; font-size:9px; font-weight:700; }
-- QDialog#designerPreview QLabel#issueLine { color:#8b1d1d; padding:3px 6px; }
-- QDialog#designerPreview QLabel#emptyPanel { color:#5f5f5f; padding:8px; }
-- QDialog#designerPreview QPushButton#buttonPrimary { min-width:72px; padding:2px 10px; border:1px solid #6d1616; color:#fff; background:qlineargradient(x1:0,y1:0,x2:0,y2:1, stop:0 #a02525, stop:1 #7c1717); }
-- QDialog#designerPreview QPushButton#buttonPrimary:disabled { border-color:#a0a0a0; background:#e4e4e4; color:#9a9a9a; }
-- /* Print designer (states set from code) */
-- QDialog#PrintDesigner QLabel#lblBodyStatus[nexTone="good"] { color:#15803D; }
-- QDialog#PrintDesigner QLabel#lblBodyStatus[nexTone="bad"] { color:#9F1239; }
-- QDialog#PrintDesigner QLabel#lblDsLint[nexTone="good"] { color:#15803D; }
-- QDialog#PrintDesigner QLabel#lblDsLint[nexTone="bad"] { color:#9F1239; }
-- QDialog#PrintDesigner QLabel#chipPublished[nexTone="published"] { font-size:11px; font-weight:bold; padding:3px 9px; border-radius:9px; color:#15803D; background:#D6F0E0; }
-- QDialog#PrintDesigner QLabel#chipPublished[nexTone="unpublished"] { font-size:11px; font-weight:bold; padding:3px 9px; border-radius:9px; color:#B45309; background:#FDF0DA; }
-- QDialog#PrintDesigner QLabel#lblCanvasNote[nexTone="cleared"] { color: palette(window-text); }
-- QLabel#lblCompareVerdict[nexTone="same"] { color:#15803D; }
-- QLabel#lblCompareVerdict[nexTone="differ"] { color:#B45309; }
-- QPlainTextEdit#txtCompareSide,
-- QPlainTextEdit#txtCompareSide * { font-family:'DejaVu Sans Mono',monospace; font-size:11px; }
--
-- /* Canvas expression editor (opens over the canvas: the QWidget prefix keeps
--    it level with the canvas's own QWidget { font-size } rule, and later) */
-- QWidget QPlainTextEdit#txtExpression,
-- QWidget QPlainTextEdit#txtExpression * { font-family:'DejaVu Sans Mono','Noto Sans Mono',monospace; font-size:12px; }
-- QWidget QLabel#lblTransformsCaption { color:#5f5f5f; font-size:11px; }
-- QWidget QLabel#lblExpressionIssues { color:#B91C1C; }
-- QWidget QLabel#lblExpressionHint { color:#5f5f5f; font-size:10px; }
-- QWidget QPushButton#btnExpressionApply { background:#8b1d1d; color:#fff; border:1px solid #6e1616; padding:3px 14px; }
--
-- /* Designer preview + document preview + print options + assignments */
-- QWidget QLabel#lblPreviewResult { font-family:'DejaVu Sans Mono',monospace; font-size:11px; padding:6px 8px; background:#F4F8F5; border:1px solid #c8c8c8; }
-- QWidget QPdfView#pdfPreview,
-- QWidget QPdfView#pdfPreview * { background-color:#6e7377; }
-- QWidget QPlainTextEdit#txtPreview,
-- QWidget QPlainTextEdit#txtPreview * { font-family:'DejaVu Sans Mono','Noto Sans Mono',monospace; font-size:12px; }
-- QLabel#lblDocPreviewState { color: #6B7280; }
-- QLabel#lblDocPreviewError { background-color: #FEF2F2; border: 1px solid #FECACA; border-radius: 6px; padding: 8px; color: #991B1B; }
-- QPdfView#pdfDocPreview,
-- QPdfView#pdfDocPreview * { background-color: #E5E7EB; }
-- QPlainTextEdit#txtDocPreview,
-- QPlainTextEdit#txtDocPreview * { font-family:'DejaVu Sans Mono','Noto Sans Mono',monospace; font-size:12px; }
-- QLabel#lblPrintQuestion { font-weight: 600; }
-- QLabel#lblPrintStatus { color: #6B7280; }
-- QLabel#lblPrintFormatLine { color: #6B7280; }
-- QLabel#lblPrintFormatTitle { font-weight: 600; }
-- QLabel#lblAssignRung { font-size:11px; font-weight:bold; padding:3px 9px; border-radius:9px; color:#1D4ED8; background:#DCE7FE; }
-- QLabel#lblAssignDesignNote { color:#6B7280; font-size:11px; }
-- QLabel#lblAssignProblem { background-color:#FEF2F2; border:1px solid #FECACA; border-radius:6px; padding:8px; color:#991B1B; }
-- QPushButton#btnTemplateFilter { font-size:11px; font-weight:bold; padding:3px 9px; border-radius:9px; color:#1D4ED8; background:#DCE7FE; border:none; }
--
-- /* Print templates list */
-- QLabel#lblTemplatesTitle { font:22px; font-weight:bold; padding:4px; color:#111827; }
-- QLabel#lblTemplatesSubtitle { color:#6B7280; padding-left:8px; }
-- QLabel#lblTemplatesStatus { color:#6B7280; }
--
--
-- /* Module admin */
-- QLabel#lblModuleAdminSubtitle { color: gray; }
--
-- /* Application settings */
-- QLabel#settingsTitle { font:25px; font-weight:bold; padding:5px; color:#111827; }
-- QLabel#settingsScopeChip { font:12px; font-weight:bold; padding:4px 8px; border:1px solid #b58900; border-radius:9px; color:#b58900; }
-- QFrame#scopeBar { background:#FFFFFF; border:1px solid #E5E7EB; }
-- QLabel#settingsFieldCaption { font-weight:bold; border:none; background:transparent; }
-- /* v83: no transparent background on a check box: it hides the box outline */
-- QCheckBox#settingsChangedOnly { border: none; }
-- QTreeWidget#settingsTree { background:#FFFFFF; border:1px solid #E5E7EB; }
-- QTreeWidget#settingsTree::item { height:28px; }
-- QTreeWidget#settingsTree::item:selected { background:{{primary}}; color:{{on.primary}}; }
-- QScrollArea#settingsScroll { background:transparent; border:none; }
-- QScrollArea#settingsScroll > QWidget > QWidget { background:transparent; }
-- QLabel#settingsHint { color:#6B7280; font-size:11px; }
--
-- QLabel#settingsEmpty { color:#6B7280; padding:12px; }
-- QFrame#settingGroup { background:#FFFFFF; border:1px solid #E5E7EB; }
-- QLabel#settingGroupHead { background:#F3F4F6; color:#111827; font-weight:bold; font-size:12px; border:none; border-bottom:1px solid #E5E7EB; }
-- QWidget#settingRow[nexTone="even"] { background:#FFFFFF; border:none; }
-- QWidget#settingRow[nexTone="odd"] { background:#FAFAFA; border:none; }
-- QLabel#settingName { font-weight:bold; color:#111827; background:transparent; }
-- QLabel#settingName[nexTone="locked"] { color:#9CA3AF; }
-- QLabel#settingDescription { color:#6B7280; font-size:11px; background:transparent; }
-- QWidget#settingTextWrap,
-- QWidget#settingTextWrap * { background:transparent; }
-- QLabel#settingBadge { font-size:10px; font-weight:bold; padding:2px 7px; border-radius:8px; background:#FFFFFF; }
-- QLabel#settingBadge[nexTone="locked"] { border:1px solid #E5E7EB; color:#9CA3AF; }
-- QLabel#settingBadge[nexTone="here"] { border:1px solid {{primary}}; color:{{primary}}; }
-- QLabel#settingBadge[nexTone="from"] { border:1px solid #b58900; color:#b58900; }
-- QLabel#settingBadge[nexTone="default"] { border:1px solid #E5E7EB; color:#6B7280; }
-- QPushButton#settingReset,
-- QPushButton#settingReset * { border:none; background:transparent; padding:0px; color:{{primary}}; font-size:11px; }
--
-- /* App Themes — the theme master (menu 266) */
-- QDialog#AppThemeEntry { background-color: {{surface}}; }
-- QDialog#AppThemeEntry QLabel#lblFormTitle { font-size: 20px; font-weight: bold; color: {{text}}; }
-- QDialog#AppThemeEntry Line#lineTitle,
-- QDialog#AppThemeEntry Line#lineTitle * { color: {{border}}; }
-- QDialog#AppThemeEntry QLabel[nexRole="sectionCap"] { color: {{primary}}; font-weight: bold; font-size: 12px; }
-- QDialog#AppThemeEntry QLabel[nexRole="muted"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#AppThemeEntry QLabel[nexRole="cap"] { color: {{text.muted}}; }
-- QDialog#AppThemeEntry QLabel[nexRole="pill"] { background: {{surface.alt}}; color: {{text.muted}}; font-size: 10px; font-weight: bold; padding: 2px 10px; border-radius: 9px; }
-- QDialog#AppThemeEntry QLabel[nexRole="pill"][nexTone="primary"] { background: {{primary.soft}}; color: {{primary}}; }
-- QDialog#AppThemeEntry QLabel#lblTplPill { background: {{danger.bg}}; color: {{danger}}; }
-- QDialog#AppThemeEntry QLabel#lblChangedStrip[nexTone="warning"],
-- QDialog#AppThemeEntry QLabel#lblTplWarn[nexTone="warning"] { background: {{warning.bg}}; color: {{warning}}; padding: 8px 14px; border-radius: 4px; }
-- QDialog#AppThemeEntry QLabel#lblValidation[nexTone="danger"] { background: {{danger.bg}}; color: {{danger}}; padding: 8px 14px; border-radius: 4px; }
-- QDialog#AppThemeEntry QLabel#lblValidation[nexTone="good"] { background: {{success.bg}}; color: {{success}}; padding: 8px 14px; border-radius: 4px; font-weight: 600; }
-- QDialog#AppThemeEntry QTabWidget#tabs::pane { border: none; border-top: 1px solid {{border}}; }
-- QDialog#AppThemeEntry QTabWidget#tabs QTabBar::tab { padding: 7px 22px; margin-right: 4px; border: 1px solid {{border}}; border-bottom: none; border-top-left-radius: 4px; border-top-right-radius: 4px; background: {{surface.alt}}; color: {{text.muted}}; }
-- QDialog#AppThemeEntry QTabWidget#tabs QTabBar::tab:selected { background: {{surface}}; color: {{text}}; font-weight: bold; border-top: 3px solid {{primary}}; }
-- QDialog#AppThemeEntry QTableWidget { border: 1px solid {{border}}; border-radius: 4px; gridline-color: {{border}}; }
-- QDialog#AppThemeEntry QTableWidget::item { padding: 2px 6px; }
-- QDialog#AppThemeEntry QPlainTextEdit#txtTemplate { border: 1px solid {{border}}; border-radius: 4px; background: {{surface}}; color: {{text}}; }
-- QDialog#AppThemeEntry QWidget#previewCard { background: transparent; }
--
--
-- /* TillMastersEntry — Till Masters (menu 275). The look of the approved mockups
--    share/till/till_{counter,safe,reason,denomination}_master_ui_mockup.png:
--    a grey page, the tab's list + form on one white card, maroon section
--    captions ruled off in the form, chips in the lists, a facts card. */
-- QDialog#TillMastersEntry,
-- QWidget QDialog#TillMastersEntry,
-- QDialog#TillMastersEntry QDialog { background-color: {{surface.alt}}; }
-- QDialog#TillMastersEntry QLabel[nexRole="title"] { font-size: 22px; font-weight: bold; color: {{text}}; }
-- QDialog#TillMastersEntry QLabel[nexRole="muted"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#TillMastersEntry QLabel[nexRole="sectionCap"] { color: {{primary}}; font-weight: bold; font-size: 12px; }
-- QDialog#TillMastersEntry QLabel[nexRole="formCap"] { color: {{primary}}; font-weight: bold; font-size: 12px; padding: 6px 0 5px 0; border: 0px solid {{border}}; border-bottom-width: 1px; }
-- QDialog#TillMastersEntry QLabel[nexRole="cap"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#TillMastersEntry QLabel[nexRole="pill"] { background: {{surface.alt}}; color: {{text.muted}}; font-size: 11px; font-weight: bold; padding: 2px 10px; border-radius: 9px; }
-- QDialog#TillMastersEntry QLabel[nexRole="pill"][nexTone="warning"] { background: {{warning.bg}}; color: {{warning}}; }
-- QDialog#TillMastersEntry QLabel[nexRole="pill"][nexTone="primary"] { background: {{primary.soft}}; color: {{primary}}; }
-- QDialog#TillMastersEntry QLabel[nexRole="pill"][nexTone="info"] { background: {{info.bg}}; color: {{info}}; }
-- QDialog#TillMastersEntry QLabel#lblCtrWarn[nexTone="warning"],
-- QDialog#TillMastersEntry QLabel#lblSafeWarn[nexTone="warning"],
-- QDialog#TillMastersEntry QLabel#lblRsnWarn[nexTone="warning"],
-- QDialog#TillMastersEntry QLabel#lblDenWarn[nexTone="warning"] { background: {{warning.bg}}; color: {{warning}}; border: 1px solid #F5D78E; border-radius: 4px; padding: 7px 12px; }
-- QDialog#TillMastersEntry QFrame[nexRole="facts"] { background: #F8FAFC; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#TillMastersEntry QFrame[nexRole="facts"] QLabel { background: transparent; border: none; color: {{text}}; }
-- QDialog#TillMastersEntry QFrame[nexRole="facts"] QLabel[nexRole="cap"] { color: {{text.muted}}; }
-- QDialog#TillMastersEntry QFrame[nexRole="facts"] QLabel[nexTone="danger"] { color: {{danger}}; }
-- QDialog#TillMastersEntry QTabWidget#tabs::pane { background: {{surface}}; border: 1px solid {{border}}; border-radius: 6px; top: -1px; }
-- QDialog#TillMastersEntry QTabWidget#tabs > QWidget,
-- QDialog#TillMastersEntry QTabWidget#tabs QStackedWidget > QWidget { background: {{surface}}; }
-- QDialog#TillMastersEntry QTabWidget#tabs QTabBar::tab { padding: 8px 22px; margin-right: 4px; border: 1px solid {{border}}; border-bottom: none; border-top-left-radius: 6px; border-top-right-radius: 6px; background: {{surface.alt}}; color: {{text.muted}}; }
-- QDialog#TillMastersEntry QTabWidget#tabs QTabBar::tab:selected { background: {{surface}}; color: {{text}}; font-weight: bold; border-top: 3px solid {{primary}}; }
-- QDialog#TillMastersEntry QListWidget#lstRsnCategories { border: none; background: {{surface}}; font-family: "DejaVu Sans Mono", "Consolas", monospace; font-size: 11px; outline: 0; }
-- QDialog#TillMastersEntry QListWidget#lstRsnCategories::item { border-radius: 4px; }
-- QDialog#TillMastersEntry QListWidget#lstRsnCategories::item:selected { background: {{table.free}}; color: {{text}}; border: 1px solid #F5D78E; }
-- QDialog#TillMastersEntry QTableWidget { border: 1px solid #CBD0D7; gridline-color: #DCDFE4; }
-- QDialog#TillMastersEntry QTableWidget#tblDenPreview { selection-background-color: transparent; }
--
-- /* TillOpenSessionDialog — S1 Open Till Session (menu 272).
--    Mockup share/till/till_open_session_ui_mockup.png: two white cards on a
--    grey page, a facts strip, maroon ruled captions, count grids, a summary
--    card, the amber approval band, F10 Open primary. */
-- QDialog#TillOpenSessionDialog,
-- QWidget QDialog#TillOpenSessionDialog,
-- QDialog#TillOpenSessionDialog QDialog { background-color: {{surface.alt}}; }
-- QDialog#TillOpenSessionDialog QFrame[nexRole="card"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 8px; }
-- QDialog#TillOpenSessionDialog QFrame[nexRole="card"] QLabel,
-- QDialog#TillOpenSessionDialog QFrame[nexRole="card"] QRadioButton { background: transparent; }
-- QDialog#TillOpenSessionDialog QLabel[nexRole="dlgTitle"] { font-size: 15px; font-weight: bold; color: {{text}}; }
-- QDialog#TillOpenSessionDialog QLabel[nexRole="dlgSubTitle"] { font-size: 14px; font-weight: bold; color: {{text}}; }
-- QDialog#TillOpenSessionDialog QLabel[nexRole="strong"] { font-weight: bold; color: {{text}}; }
-- QDialog#TillOpenSessionDialog QLabel[nexRole="muted"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#TillOpenSessionDialog QLabel[nexRole="cap"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#TillOpenSessionDialog QLabel[nexRole="code"] { color: {{text.muted}}; font-family: "DejaVu Sans Mono", "Consolas", monospace; font-size: 11px; }
-- QDialog#TillOpenSessionDialog QLabel#lblMismatchCode[nexRole="code"] { color: {{warning}}; font-weight: bold; }
-- QDialog#TillOpenSessionDialog QLabel[nexRole="formCap"] { color: {{primary}}; font-weight: bold; font-size: 12px; padding: 6px 0 5px 0; border: 0px solid {{border}}; border-bottom-width: 1px; }
-- QDialog#TillOpenSessionDialog QLabel[nexRole="pill"] { background: {{surface.alt}}; color: {{text.muted}}; font-size: 11px; font-weight: bold; padding: 3px 10px; border-radius: 10px; }
-- QDialog#TillOpenSessionDialog QLabel[nexRole="pill"][nexTone="primary"] { background: {{primary}}; color: {{on.primary}}; }
-- QDialog#TillOpenSessionDialog QLabel[nexRole="pill"][nexTone="info"] { background: {{info}}; color: {{on.primary}}; }
-- QDialog#TillOpenSessionDialog QLabel[nexRole="pill"][nexTone="warning"] { background: {{warning}}; color: {{on.primary}}; font-size: 10px; padding: 2px 8px; }
-- QDialog#TillOpenSessionDialog QFrame[nexRole="facts"] { background: #F8FAFC; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#TillOpenSessionDialog QFrame[nexRole="facts"] QLabel { background: transparent; border: none; color: {{text}}; }
-- QDialog#TillOpenSessionDialog QFrame[nexRole="facts"] QLabel[nexRole="cap"] { color: {{text.muted}}; }
-- QDialog#TillOpenSessionDialog QFrame#frameFacts QLabel[nexRole="cap"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#TillOpenSessionDialog QFrame#frameFacts QLabel#valCounter,
-- QDialog#TillOpenSessionDialog QFrame#frameFacts QLabel#valDate,
-- QDialog#TillOpenSessionDialog QFrame#frameFacts QLabel#valCashier,
-- QDialog#TillOpenSessionDialog QFrame#frameFacts QLabel#valSessionNo,
-- QDialog#TillOpenSessionDialog QFrame#frameFacts QLabel#valDay { background: {{surface}}; border: 1px solid {{border}}; border-radius: 3px; padding: 3px 8px; }
-- QDialog#TillOpenSessionDialog QLabel[nexRole="figure"] { font-size: 15px; font-weight: bold; color: {{text}}; }
-- QDialog#TillOpenSessionDialog QLabel[nexRole="figure"][nexTone="danger"] { color: {{danger}}; }
-- QDialog#TillOpenSessionDialog QLabel[nexRole="figure"][nexTone="warning"] { color: {{warning}}; }
-- QDialog#TillOpenSessionDialog QLabel[nexRole="figure"][nexTone="success"] { color: {{success}}; }
-- QDialog#TillOpenSessionDialog QLabel#valLiveGauge[nexTone="warning"] { color: #C2410C; font-weight: bold; }
-- QDialog#TillOpenSessionDialog QFrame[nexRole="approval"] { background: #FFFBEB; border: 1px solid #F5D78E; border-radius: 6px; }
-- QDialog#TillOpenSessionDialog QFrame[nexRole="approval"] QLabel { background: transparent; border: none; }
-- QDialog#TillOpenSessionDialog QFrame[nexRole="approval"] QLabel#valMismatchAmount { color: {{danger}}; font-weight: bold; }
-- QDialog#TillOpenSessionDialog QFrame[nexRole="approval"] QLabel[nexRole="muted"] { color: #92400E; font-size: 11px; }
-- QDialog#TillOpenSessionDialog QLabel#lblWarn[nexTone="warning"] { color: {{warning}}; }
-- QDialog#TillOpenSessionDialog QLabel#lblWarn[nexTone="danger"] { color: {{danger}}; font-weight: bold; }
-- QDialog#TillOpenSessionDialog QTableWidget { border: 1px solid #CBD0D7; gridline-color: #DCDFE4; background: {{surface}}; }
-- QDialog#TillOpenSessionDialog QTableWidget QSpinBox { border: 1px solid {{border}}; border-radius: 3px; margin: 2px 4px; background: {{surface}}; }
-- QDialog#TillOpenSessionDialog QTableWidget QSpinBox:focus { border: 2px solid {{primary}}; }
-- QDialog#TillOpenSessionDialog QPushButton[nexRole="danger"] { background: {{surface}}; color: {{danger}}; border: 1px solid {{danger}}; border-radius: 4px; padding: 6px 18px; font-weight: bold; }
-- QDialog#TillOpenSessionDialog QPushButton[nexRole="danger"]:disabled { color: #E3A3A8; border-color: #F1C9CC; }
-- QDialog#TillOpenSessionDialog QPushButton#btnOpen,
-- QDialog#TillOpenSessionDialog QPushButton#btnNotNow,
-- QDialog#TillOpenSessionDialog QPushButton#btnResume { min-width: 130px; padding: 6px 18px; font-weight: bold; }
--
-- /* TillEndShiftDialog — S4 End Shift, the blind close (opened from Open Till).
--    Mockup share/till/till_end_shift_ui_mockup.png: one white card, four step
--    pills, the green step-1 band, ruled captions, the hidden-expected bar, the
--    three answers (the one given lit), the close band, F10 Submit primary. */
-- QDialog#TillEndShiftDialog,
-- QWidget QDialog#TillEndShiftDialog,
-- QDialog#TillEndShiftDialog QDialog { background-color: {{surface.alt}}; }
-- QDialog#TillEndShiftDialog QFrame[nexRole="card"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 8px; }
-- QDialog#TillEndShiftDialog QFrame[nexRole="card"] QLabel { background: transparent; }
-- QDialog#TillEndShiftDialog QLabel[nexRole="dlgTitle"] { font-size: 15px; font-weight: bold; color: {{text}}; }
-- QDialog#TillEndShiftDialog QLabel[nexRole="strong"] { font-weight: bold; color: {{text}}; }
-- QDialog#TillEndShiftDialog QLabel[nexRole="muted"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#TillEndShiftDialog QLabel[nexRole="cap"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#TillEndShiftDialog QLabel[nexRole="code"] { color: {{text.muted}}; font-family: "DejaVu Sans Mono", "Consolas", monospace; font-size: 11px; }
-- QDialog#TillEndShiftDialog QLabel[nexRole="formCap"] { color: {{primary}}; font-weight: bold; font-size: 12px; padding: 6px 0 5px 0; border: 0px solid {{border}}; border-bottom-width: 1px; }
-- QDialog#TillEndShiftDialog QLabel[nexRole="figure"] { font-size: 15px; font-weight: bold; color: {{text}}; }
-- QDialog#TillEndShiftDialog QLabel[nexRole="hiddenFigure"] { background: {{border}}; border-radius: 3px; min-height: 12px; max-height: 12px; }
-- QDialog#TillEndShiftDialog QLabel[nexRole="pill"] { background: {{surface.alt}}; color: {{text.muted}}; font-size: 10px; font-weight: bold; padding: 2px 8px; border-radius: 9px; }
-- QDialog#TillEndShiftDialog QLabel[nexRole="pill"][nexTone="success"] { background: {{success}}; color: {{on.primary}}; }
-- QDialog#TillEndShiftDialog QLabel[nexRole="pill"][nexTone="warning"] { background: #C2410C; color: {{on.primary}}; }
-- QDialog#TillEndShiftDialog QLabel[nexRole="pill"][nexTone="danger"] { background: {{primary}}; color: {{on.primary}}; }
-- QDialog#TillEndShiftDialog QLabel[nexRole="step"] { border: 1px solid {{border}}; border-radius: 12px; padding: 6px 16px; font-weight: bold; background: {{surface.alt}}; color: {{text.muted}}; }
-- QDialog#TillEndShiftDialog QLabel[nexRole="step"][nexTone="done"] { background: {{success.bg}}; border-color: {{success}}; color: {{success}}; }
-- QDialog#TillEndShiftDialog QLabel[nexRole="step"][nexTone="current"] { background: {{primary.softer}}; border-color: {{primary}}; color: {{primary}}; }
-- QDialog#TillEndShiftDialog QFrame[nexRole="stepBand"] { background: #F0FDF4; border: 1px solid #BBF7D0; border-radius: 6px; }
-- QDialog#TillEndShiftDialog QFrame[nexRole="facts"] { background: #F8FAFC; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#TillEndShiftDialog QFrame[nexRole="facts"] QLabel { background: transparent; border: none; }
-- QDialog#TillEndShiftDialog QFrame[nexRole="facts"] QLabel[nexRole="hiddenFigure"] { background: {{border}}; }
-- QDialog#TillEndShiftDialog QFrame[nexRole="answer"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#TillEndShiftDialog QFrame[nexRole="answer"] QLabel { background: transparent; border: none; }
-- QDialog#TillEndShiftDialog QFrame[nexRole="answer"][nexTone="success"][nexState="on"] { background: #F0FDF4; border: 2px solid {{success}}; }
-- QDialog#TillEndShiftDialog QFrame[nexRole="answer"][nexTone="warning"][nexState="on"] { background: #FFF7ED; border: 2px solid #C2410C; }
-- QDialog#TillEndShiftDialog QFrame[nexRole="answer"][nexTone="danger"][nexState="on"] { background: #FDF2F2; border: 2px solid {{primary}}; }
-- QDialog#TillEndShiftDialog QFrame[nexRole="answer"][nexState="off"] QLabel { color: #9CA3AF; }
-- QDialog#TillEndShiftDialog QFrame[nexRole="approval"] { background: #F0FDF4; border: 1px solid #BBF7D0; border-radius: 6px; }
-- QDialog#TillEndShiftDialog QFrame[nexRole="approval"] QLabel { background: transparent; border: none; }
-- QDialog#TillEndShiftDialog QTableWidget { border: 1px solid #CBD0D7; gridline-color: #DCDFE4; background: {{surface}}; }
-- QDialog#TillEndShiftDialog QTableWidget QSpinBox,
-- QDialog#TillEndShiftDialog QTableWidget QDoubleSpinBox,
-- QDialog#TillEndShiftDialog QTableWidget QLineEdit { border: 1px solid {{border}}; border-radius: 3px; margin: 2px 4px; background: {{surface}}; }
-- QDialog#TillEndShiftDialog QTableWidget QSpinBox:focus,
-- QDialog#TillEndShiftDialog QTableWidget QDoubleSpinBox:focus,
-- QDialog#TillEndShiftDialog QTableWidget QLineEdit:focus { border: 2px solid {{primary}}; }
-- QDialog#TillEndShiftDialog QPushButton#btnSubmit,
-- QDialog#TillEndShiftDialog QPushButton#btnBack,
-- QDialog#TillEndShiftDialog QPushButton#btnCloseSession { min-width: 130px; padding: 6px 18px; font-weight: bold; }
-- /* v85: End Shift, a typed Cash total locks the notes and coins: they look grey */
-- QDialog#TillEndShiftDialog QTableWidget:disabled,QDialog#TillEndShiftDialog QTableWidget::item:disabled{color:#9CA3AF}
-- QDialog#TillEndShiftDialog QTableWidget#tblNotes QHeaderView::section:disabled,QDialog#TillEndShiftDialog QTableWidget#tblCoins QHeaderView::section:disabled{color:#9CA3AF}
-- QDialog#TillEndShiftDialog QTableWidget QSpinBox:disabled,QDialog#TillEndShiftDialog QTableWidget QDoubleSpinBox:disabled{background:{{surface.alt}}}
-- QDialog#TillOpenSessionDialog QPushButton#btnEndShift { min-width: 110px; padding: 6px 14px; font-weight: bold; }
--
-- /* TillCashMovementDialog — S3 Cash Movement rev 3 (2026-10-12): header with
--    the session line + a direction pill, four equal mode tiles, the form beside
--    a summary card (big amount), the count grids below, Close / Post right. */
-- QDialog#TillCashMovementDialog,
-- QWidget QDialog#TillCashMovementDialog,
-- QDialog#TillCashMovementDialog QDialog { background-color: {{surface.alt}}; }
-- QDialog#TillCashMovementDialog QFrame[nexRole="card"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 8px; }
-- QDialog#TillCashMovementDialog QFrame[nexRole="card"] QLabel { background: transparent; }
-- QDialog#TillCashMovementDialog QLabel[nexRole="dlgTitle"] { font-size: 16px; font-weight: bold; color: {{text}}; }
-- QDialog#TillCashMovementDialog QLabel[nexRole="muted"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#TillCashMovementDialog QLabel[nexRole="cap"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#TillCashMovementDialog QLabel[nexRole="sectionCap"] { color: {{text.muted}}; font-size: 11px; font-weight: bold; letter-spacing: 0.5px; }
-- QDialog#TillCashMovementDialog QLabel[nexRole="figure"] { font-size: 26px; font-weight: bold; color: {{text}}; }
-- QDialog#TillCashMovementDialog QLabel[nexRole="pill"] { background: {{surface.alt}}; color: {{text.muted}}; font-size: 11px; font-weight: bold; padding: 4px 12px; border-radius: 11px; }
-- QDialog#TillCashMovementDialog QLabel[nexRole="pill"][nexTone="success"] { background: #0F766E; color: {{on.primary}}; }
-- QDialog#TillCashMovementDialog QLabel[nexRole="pill"][nexTone="info"] { background: {{info}}; color: {{on.primary}}; }
-- QDialog#TillCashMovementDialog QFrame[nexRole="facts"] { background: #F8FAFC; border: 1px solid {{border}}; border-radius: 8px; }
-- QDialog#TillCashMovementDialog QFrame[nexRole="facts"] QLabel { background: transparent; border: none; }
-- QDialog#TillCashMovementDialog QFrame[nexRole="facts"] QFrame#lineSummary { border: none; border-top: 1px solid {{border}}; max-height: 1px; }
-- QDialog#TillCashMovementDialog QFrame#lineFoot { border: none; border-top: 1px solid {{border}}; max-height: 1px; }
-- QDialog#TillCashMovementDialog QPushButton[nexRole="mode"] { min-height: 44px; padding: 6px 14px; text-align: left; font-weight: bold; }
-- QDialog#TillCashMovementDialog QLabel#lblWarn[nexTone="warning"] { color: {{warning}}; }
-- QDialog#TillCashMovementDialog QTableWidget { border: 1px solid #CBD0D7; gridline-color: #DCDFE4; background: {{surface}}; }
-- QDialog#TillCashMovementDialog QTableWidget QSpinBox { border: 1px solid {{border}}; border-radius: 3px; margin: 2px 4px; background: {{surface}}; }
-- QDialog#TillCashMovementDialog QTableWidget QSpinBox:focus { border: 2px solid {{primary}}; }
-- QDialog#TillCashMovementDialog QPushButton#btnPost,
-- QDialog#TillCashMovementDialog QPushButton#btnEsc { padding: 7px 18px; font-weight: bold; }
-- QDialog#TillOpenSessionDialog QPushButton#btnCashMovement { min-width: 120px; padding: 6px 14px; font-weight: bold; }
--
-- /* TillSessionCockpit — S5 Session Cockpit (Enter on Till Sessions, menu 273).
--    Mockup share/till/till_session_cockpit_ui_mockup.png: one white card, big
--    title + status pill, a boxed facts strip, the count tiles, the tender
--    reconciliation, doc tabs + timeline, the amber approval band, the verb bar. */
-- QDialog#TillSessionCockpit,
-- QWidget QDialog#TillSessionCockpit,
-- QDialog#TillSessionCockpit QDialog { background-color: {{surface.alt}}; }
-- QDialog#TillSessionCockpit QFrame[nexRole="card"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 8px; }
-- QDialog#TillSessionCockpit QFrame[nexRole="card"] QLabel { background: transparent; }
-- QDialog#TillSessionCockpit QLabel[nexRole="title"] { font-size: 20px; font-weight: bold; color: {{text}}; }
-- QDialog#TillSessionCockpit QLabel[nexRole="muted"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#TillSessionCockpit QLabel[nexRole="cap"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#TillSessionCockpit QLabel[nexRole="code"] { color: {{text.muted}}; font-family: "DejaVu Sans Mono", "Consolas", monospace; font-size: 11px; }
-- QDialog#TillSessionCockpit QLabel[nexRole="formCap"] { color: {{primary}}; font-weight: bold; font-size: 12px; padding: 6px 0 5px 0; border: 0px solid {{border}}; border-bottom-width: 1px; }
-- QDialog#TillSessionCockpit QLabel[nexRole="pill"] { background: {{surface.alt}}; color: {{text.muted}}; font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; }
-- QDialog#TillSessionCockpit QLabel[nexRole="pill"][nexTone="danger"] { background: {{primary}}; color: {{on.primary}}; }
-- QDialog#TillSessionCockpit QLabel[nexRole="pill"][nexTone="success"] { background: {{success}}; color: {{on.primary}}; }
-- QDialog#TillSessionCockpit QLabel[nexRole="pill"][nexTone="warning"] { background: #C2410C; color: {{on.primary}}; font-size: 10px; padding: 2px 8px; }
-- QDialog#TillSessionCockpit QLabel[nexRole="pill"][nexTone="info"] { background: {{info}}; color: {{on.primary}}; }
-- QDialog#TillSessionCockpit QFrame[nexRole="facts"] { background: #F8FAFC; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#TillSessionCockpit QFrame[nexRole="facts"] QLabel { background: transparent; border: none; }
-- QDialog#TillSessionCockpit QFrame[nexRole="facts"] QLabel[nexRole="factValue"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 3px; padding: 3px 8px; color: {{text}}; }
-- QDialog#TillSessionCockpit QFrame[nexRole="tile"] { background: #F8FAFC; border: 1px solid {{border}}; border-radius: 6px; min-width: 76px; }
-- QDialog#TillSessionCockpit QFrame[nexRole="tile"] QLabel { background: transparent; border: none; }
-- QDialog#TillSessionCockpit QLabel[nexRole="figure"] { font-size: 15px; font-weight: bold; color: {{text}}; }
-- QDialog#TillSessionCockpit QLabel[nexRole="figure"][nexTone="warning"] { color: #C2410C; }
-- QDialog#TillSessionCockpit QFrame[nexRole="approval"] { background: #FFFBEB; border: 1px solid #F5D78E; border-radius: 6px; }
-- QDialog#TillSessionCockpit QFrame[nexRole="approval"] QLabel { background: transparent; border: none; }
-- QDialog#TillSessionCockpit QFrame[nexRole="approval"] QLabel#lblApprovalCode { color: {{warning}}; font-weight: bold; }
-- QDialog#TillSessionCockpit QFrame[nexRole="approval"] QLabel#valApprovalAmount { color: {{danger}}; font-weight: bold; }
-- QDialog#TillSessionCockpit QFrame[nexRole="approval"] QLabel[nexRole="muted"] { color: #92400E; font-size: 11px; }
-- QDialog#TillSessionCockpit QTableWidget { border: 1px solid #CBD0D7; gridline-color: #DCDFE4; background: {{surface}}; }
-- QDialog#TillSessionCockpit QTabWidget#tabsDocs::pane { border: none; border-top: 1px solid {{border}}; }
-- QDialog#TillSessionCockpit QTabWidget#tabsDocs QTabBar::tab { padding: 6px 16px; border: none; background: transparent; color: {{text.muted}}; }
-- QDialog#TillSessionCockpit QTabWidget#tabsDocs QTabBar::tab:selected { color: {{primary}}; font-weight: bold; border-bottom: 2px solid {{primary}}; }
-- QDialog#TillSessionCockpit QPushButton[nexRole="accent"] { color: #6D28D9; border: 1px solid #A78BFA; background: {{surface}}; }
-- QDialog#TillSessionCockpit QPushButton[nexRole="danger"] { color: {{danger}}; border: 1px solid {{danger}}; background: {{surface}}; }
-- QDialog#TillSessionCockpit QPushButton[nexRole="accent"]:disabled { color: #C4B5FD; border-color: #DDD6FE; }
-- QDialog#TillSessionCockpit QPushButton[nexRole="danger"]:disabled { color: #E3A3A8; border-color: #F1C9CC; }
-- QDialog#TillSessionCockpit QPushButton { min-width: 96px; padding: 6px 14px; font-weight: bold; }
--
-- /* TillBusinessDayEntry — Business Day (menu 274): Day Open, the day's
--    checklist (client reading), sessions of the day, the day in numbers.
--    Mockup share/till/till_day_close_ui_mockup.png. */
-- QDialog#TillBusinessDayEntry,
-- QWidget QDialog#TillBusinessDayEntry,
-- QDialog#TillBusinessDayEntry QDialog { background-color: {{surface.alt}}; }
-- QDialog#TillBusinessDayEntry QFrame[nexRole="card"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 8px; }
-- QDialog#TillBusinessDayEntry QFrame[nexRole="card"] QLabel { background: transparent; }
-- QDialog#TillBusinessDayEntry QLabel[nexRole="title"] { font-size: 20px; font-weight: bold; color: {{text}}; }
-- QDialog#TillBusinessDayEntry QLabel[nexRole="muted"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#TillBusinessDayEntry QLabel[nexRole="strong"] { font-weight: bold; color: {{text}}; }
-- QDialog#TillBusinessDayEntry QLabel[nexRole="cap"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#TillBusinessDayEntry QLabel[nexRole="code"] { color: {{text.muted}}; font-family: "DejaVu Sans Mono", "Consolas", monospace; font-size: 11px; }
-- QDialog#TillBusinessDayEntry QLabel[nexRole="formCap"] { color: {{primary}}; font-weight: bold; font-size: 12px; padding: 6px 0 5px 0; border: 0px solid {{border}}; border-bottom-width: 1px; }
-- QDialog#TillBusinessDayEntry QLabel[nexRole="pill"] { background: {{surface.alt}}; color: {{text.muted}}; font-size: 10px; font-weight: bold; padding: 3px 10px; border-radius: 9px; }
-- QDialog#TillBusinessDayEntry QLabel[nexRole="pill"][nexTone="info"] { background: {{info}}; color: {{on.primary}}; }
-- QDialog#TillBusinessDayEntry QLabel[nexRole="pill"][nexTone="success"],
-- QDialog#TillBusinessDayEntry QLabel[nexRole="pill"][nexTone="green"] { background: {{success}}; color: {{on.primary}}; }
-- QDialog#TillBusinessDayEntry QLabel[nexRole="pill"][nexTone="warning"],
-- QDialog#TillBusinessDayEntry QLabel[nexRole="pill"][nexTone="amber"] { background: #C2410C; color: {{on.primary}}; }
-- QDialog#TillBusinessDayEntry QLabel[nexRole="pill"][nexTone="danger"],
-- QDialog#TillBusinessDayEntry QLabel[nexRole="pill"][nexTone="red"] { background: {{danger}}; color: {{on.primary}}; }
-- QDialog#TillBusinessDayEntry QLabel[nexRole="pill"][nexTone="grey"] { background: #9CA3AF; color: {{on.primary}}; }
-- QDialog#TillBusinessDayEntry QFrame[nexRole="facts"] { background: #F8FAFC; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#TillBusinessDayEntry QFrame[nexRole="facts"] QLabel { background: transparent; border: none; }
-- QDialog#TillBusinessDayEntry QFrame[nexRole="facts"] QLabel[nexRole="factValue"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 3px; padding: 3px 8px; color: {{text}}; }
-- QDialog#TillBusinessDayEntry QFrame[nexRole="check"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#TillBusinessDayEntry QFrame[nexRole="check"][nexTone="amber"] { background: #FFF7ED; border-color: #FBD5B5; }
-- QDialog#TillBusinessDayEntry QFrame[nexRole="check"][nexTone="red"] { background: #FEF2F2; border-color: #FECACA; }
-- QDialog#TillBusinessDayEntry QFrame[nexRole="check"][nexTone="info"] { background: {{info.bg}}; border-color: #BFDBFE; }
-- QDialog#TillBusinessDayEntry QFrame[nexRole="check"][nexTone="grey"] { background: #F9FAFB; }
-- QDialog#TillBusinessDayEntry QFrame[nexRole="check"] QLabel { background: transparent; border: none; }
-- QDialog#TillBusinessDayEntry QFrame[nexRole="check"] QLabel[nexRole="pill"] { padding: 3px 4px; }
-- QDialog#TillBusinessDayEntry QPushButton[nexRole="checkAction"] { color: #C2410C; border: 1px solid #C2410C; background: {{surface}}; min-width: 130px; padding: 5px 12px; font-weight: bold; }
-- QDialog#TillBusinessDayEntry QFrame[nexTone="red"] QPushButton[nexRole="checkAction"] { color: {{danger}}; border-color: {{danger}}; }
-- QDialog#TillBusinessDayEntry QPushButton[nexRole="checkAction"]:disabled { color: #F2B78F; border-color: #FBD5B5; }
-- QDialog#TillBusinessDayEntry QFrame[nexRole="numbers"] { background: #F8FAFC; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#TillBusinessDayEntry QFrame[nexRole="numbers"] QLabel { background: transparent; border: none; }
-- QDialog#TillBusinessDayEntry QLabel[nexRole="numSection"] { color: {{primary}}; font-weight: bold; font-size: 11px; padding-top: 8px; }
-- QDialog#TillBusinessDayEntry QLabel[nexRole="numName"] { color: {{text.muted}}; }
-- QDialog#TillBusinessDayEntry QLabel[nexRole="numValue"] { color: {{text}}; font-weight: bold; }
-- QDialog#TillBusinessDayEntry QLabel[nexRole="numValue"][nexTone="danger"] { color: {{danger}}; }
-- QDialog#TillBusinessDayEntry QLabel[nexRole="numValue"][nexTone="success"] { color: {{success}}; }
-- QDialog#TillBusinessDayEntry QLabel[nexRole="numValue"][nexTone="warning"] { color: #C2410C; }
-- QDialog#TillBusinessDayEntry QFrame[nexRole="approval"] { background: #FFFBEB; border: 1px solid #F5D78E; border-radius: 6px; }
-- QDialog#TillBusinessDayEntry QFrame[nexRole="approval"][nexTone="success"] { background: #F0FDF4; border-color: #BBF7D0; }
-- QDialog#TillBusinessDayEntry QFrame[nexRole="approval"][nexTone="danger"] { background: #FEF2F2; border-color: #FECACA; }
-- QDialog#TillBusinessDayEntry QFrame[nexRole="approval"] QLabel { background: transparent; border: none; }
-- QDialog#TillBusinessDayEntry QPushButton[nexRole="warn"] { color: #C2410C; border: 1px solid #C2410C; background: {{surface}}; }
-- QDialog#TillBusinessDayEntry QPushButton[nexRole="warn"]:disabled { color: #F2B78F; border-color: #FBD5B5; }
-- QDialog#TillBusinessDayEntry QPushButton { min-width: 110px; padding: 6px 14px; font-weight: bold; }
-- QDialog#TillBusinessDayEntry QTabWidget#tabsMain::pane { border: none; border-top: 1px solid {{border}}; }
-- QDialog#TillBusinessDayEntry QTabWidget#tabsMain QTabBar::tab { padding: 6px 16px; border: none; background: transparent; color: {{text.muted}}; }
-- QDialog#TillBusinessDayEntry QTabWidget#tabsMain QTabBar::tab:selected { color: {{primary}}; font-weight: bold; border-bottom: 2px solid {{primary}}; }
--
-- /* TillSafeOffice — Cash Office (menu 287, till notes 118): the safe's
--    balance, count, remittance to the bank. The Business Day block's look
--    (mockup share/till/till_cash_office_ui_mockup.png). */
-- QDialog#TillSafeOffice,
-- QWidget QDialog#TillSafeOffice,
-- QDialog#TillSafeOffice QDialog { background-color: {{surface.alt}}; }
-- QDialog#TillSafeOffice QFrame[nexRole="card"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 8px; }
-- QDialog#TillSafeOffice QFrame[nexRole="card"] QLabel { background: transparent; }
-- QDialog#TillSafeOffice QLabel[nexRole="title"] { font-size: 20px; font-weight: bold; color: {{text}}; }
-- QDialog#TillSafeOffice QLabel[nexRole="muted"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#TillSafeOffice QLabel[nexRole="strong"] { font-weight: bold; color: {{text}}; }
-- QDialog#TillSafeOffice QLabel[nexRole="cap"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#TillSafeOffice QLabel[nexRole="code"] { color: {{text.muted}}; font-family: "DejaVu Sans Mono", "Consolas", monospace; font-size: 11px; }
-- QDialog#TillSafeOffice QLabel[nexRole="formCap"] { color: {{primary}}; font-weight: bold; font-size: 12px; padding: 6px 0 5px 0; border: 0px solid {{border}}; border-bottom-width: 1px; }
-- QDialog#TillSafeOffice QLabel[nexRole="pill"] { background: {{surface.alt}}; color: {{text.muted}}; font-size: 10px; font-weight: bold; padding: 3px 10px; border-radius: 9px; }
-- QDialog#TillSafeOffice QLabel[nexRole="pill"][nexTone="info"] { background: {{info}}; color: {{on.primary}}; }
-- QDialog#TillSafeOffice QLabel[nexRole="pill"][nexTone="success"],
-- QDialog#TillSafeOffice QLabel[nexRole="pill"][nexTone="green"] { background: {{success}}; color: {{on.primary}}; }
-- QDialog#TillSafeOffice QLabel[nexRole="pill"][nexTone="warning"],
-- QDialog#TillSafeOffice QLabel[nexRole="pill"][nexTone="amber"] { background: #C2410C; color: {{on.primary}}; }
-- QDialog#TillSafeOffice QLabel[nexRole="pill"][nexTone="danger"],
-- QDialog#TillSafeOffice QLabel[nexRole="pill"][nexTone="red"] { background: {{danger}}; color: {{on.primary}}; }
-- QDialog#TillSafeOffice QLabel[nexRole="pill"][nexTone="grey"] { background: #9CA3AF; color: {{on.primary}}; }
-- QDialog#TillSafeOffice QFrame[nexRole="facts"] { background: #F8FAFC; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#TillSafeOffice QFrame[nexRole="facts"] QLabel { background: transparent; border: none; }
-- QDialog#TillSafeOffice QFrame[nexRole="facts"] QLabel[nexRole="factValue"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 3px; padding: 3px 8px; color: {{text}}; }
-- QDialog#TillSafeOffice QFrame[nexRole="check"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#TillSafeOffice QFrame[nexRole="check"][nexTone="amber"] { background: #FFF7ED; border-color: #FBD5B5; }
-- QDialog#TillSafeOffice QFrame[nexRole="check"][nexTone="red"] { background: #FEF2F2; border-color: #FECACA; }
-- QDialog#TillSafeOffice QFrame[nexRole="check"][nexTone="info"] { background: {{info.bg}}; border-color: #BFDBFE; }
-- QDialog#TillSafeOffice QFrame[nexRole="check"][nexTone="grey"] { background: #F9FAFB; }
-- QDialog#TillSafeOffice QFrame[nexRole="check"] QLabel { background: transparent; border: none; }
-- QDialog#TillSafeOffice QFrame[nexRole="check"] QLabel[nexRole="pill"] { padding: 3px 4px; }
-- QDialog#TillSafeOffice QPushButton[nexRole="checkAction"] { color: #C2410C; border: 1px solid #C2410C; background: {{surface}}; min-width: 130px; padding: 5px 12px; font-weight: bold; }
-- QDialog#TillSafeOffice QFrame[nexTone="red"] QPushButton[nexRole="checkAction"] { color: {{danger}}; border-color: {{danger}}; }
-- QDialog#TillSafeOffice QPushButton[nexRole="checkAction"]:disabled { color: #F2B78F; border-color: #FBD5B5; }
-- QDialog#TillSafeOffice QFrame[nexRole="numbers"] { background: #F8FAFC; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#TillSafeOffice QFrame[nexRole="numbers"] QLabel { background: transparent; border: none; }
-- QDialog#TillSafeOffice QLabel[nexRole="numSection"] { color: {{primary}}; font-weight: bold; font-size: 11px; padding-top: 8px; }
-- QDialog#TillSafeOffice QLabel[nexRole="numName"] { color: {{text.muted}}; }
-- QDialog#TillSafeOffice QLabel[nexRole="numValue"] { color: {{text}}; font-weight: bold; }
-- QDialog#TillSafeOffice QLabel[nexRole="numValue"][nexTone="danger"] { color: {{danger}}; }
-- QDialog#TillSafeOffice QLabel[nexRole="numValue"][nexTone="success"] { color: {{success}}; }
-- QDialog#TillSafeOffice QLabel[nexRole="numValue"][nexTone="warning"] { color: #C2410C; }
-- QDialog#TillSafeOffice QFrame[nexRole="approval"] { background: #FFFBEB; border: 1px solid #F5D78E; border-radius: 6px; }
-- QDialog#TillSafeOffice QFrame[nexRole="approval"][nexTone="success"] { background: #F0FDF4; border-color: #BBF7D0; }
-- QDialog#TillSafeOffice QFrame[nexRole="approval"][nexTone="danger"] { background: #FEF2F2; border-color: #FECACA; }
-- QDialog#TillSafeOffice QFrame[nexRole="approval"] QLabel { background: transparent; border: none; }
-- QDialog#TillSafeOffice QPushButton[nexRole="warn"] { color: #C2410C; border: 1px solid #C2410C; background: {{surface}}; }
-- QDialog#TillSafeOffice QPushButton[nexRole="warn"]:disabled { color: #F2B78F; border-color: #FBD5B5; }
-- QDialog#TillSafeOffice QPushButton { min-width: 110px; padding: 6px 14px; font-weight: bold; }
-- QDialog#TillSafeOffice QTabWidget#tabsLeft::pane,
-- QDialog#TillSafeOffice QTabWidget#tabsRight::pane { border: none; border-top: 1px solid {{border}}; }
-- QDialog#TillSafeOffice QTabWidget#tabsLeft QTabBar::tab,
-- QDialog#TillSafeOffice QTabWidget#tabsRight QTabBar::tab { padding: 6px 16px; border: none; background: transparent; color: {{text.muted}}; }
-- QDialog#TillSafeOffice QTabWidget#tabsLeft QTabBar::tab:selected,
-- QDialog#TillSafeOffice QTabWidget#tabsRight QTabBar::tab:selected { color: {{primary}}; font-weight: bold; border-bottom: 2px solid {{primary}}; }
-- QDialog#TillSafeOffice QLabel[nexRole="strong"][nexTone="success"] { color: {{success}}; }
-- QDialog#TillSafeOffice QLabel[nexRole="strong"][nexTone="warning"] { color: #C2410C; }
-- QDialog#TillSafeOffice QLabel[nexRole="factValue"][nexTone="danger"] { color: {{danger}}; font-weight: bold; }
--
-- /* TillApprovalSetupEntry — Till Approval Setup (menu 276): rules (WHEN) and
--    authority (WHO). Mockups share/till/till_approval_rules_ui_mockup.png and
--    till_approval_authority_ui_mockup.png. */
-- QDialog#TillApprovalSetupEntry,
-- QWidget QDialog#TillApprovalSetupEntry,
-- QDialog#TillApprovalSetupEntry QDialog { background-color: {{surface.alt}}; }
-- QDialog#TillApprovalSetupEntry QLabel[nexRole="title"] { font-size: 22px; font-weight: bold; color: {{text}}; }
-- QDialog#TillApprovalSetupEntry QLabel[nexRole="muted"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#TillApprovalSetupEntry QLabel[nexRole="sectionCap"] { color: {{primary}}; font-weight: bold; font-size: 12px; }
-- QDialog#TillApprovalSetupEntry QLabel[nexRole="code"] { color: {{text.muted}}; font-family: "DejaVu Sans Mono", "Consolas", monospace; font-size: 11px; }
-- QDialog#TillApprovalSetupEntry QLabel[nexRole="pill"] { background: {{surface.alt}}; color: {{text.muted}}; font-size: 10px; font-weight: bold; padding: 2px 9px; border-radius: 9px; }
-- QDialog#TillApprovalSetupEntry QLabel[nexRole="pill"][nexTone="info"] { background: {{info.bg}}; color: {{info}}; }
-- QDialog#TillApprovalSetupEntry QLabel[nexRole="pill"][nexTone="branch"] { background: #EDE9FE; color: #6D28D9; }
-- QDialog#TillApprovalSetupEntry QLabel[nexRole="pill"][nexTone="warning"] { background: #C2410C; color: {{on.primary}}; }
-- QDialog#TillApprovalSetupEntry QFrame[nexRole="layer"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#TillApprovalSetupEntry QFrame[nexRole="layer"][nexTone="effective"] { border: 2px solid #7C3AED; background: #FAF5FF; }
-- QDialog#TillApprovalSetupEntry QFrame[nexRole="layer"] QLabel { background: transparent; border: none; }
-- QDialog#TillApprovalSetupEntry QLabel[nexRole="layerMark"] { color: #6D28D9; font-size: 10px; font-weight: bold; }
-- QDialog#TillApprovalSetupEntry QLabel#lblRuleWarn { background: {{warning.bg}}; color: {{warning}}; border: 1px solid #F5D78E; border-radius: 4px; padding: 7px 12px; }
-- QDialog#TillApprovalSetupEntry QFrame[nexRole="approval"] { background: #FFFBEB; border: 1px solid #F5D78E; border-radius: 6px; }
-- QDialog#TillApprovalSetupEntry QFrame[nexRole="approval"] QLabel { background: transparent; border: none; }
-- QDialog#TillApprovalSetupEntry QTableWidget { border: 1px solid #CBD0D7; gridline-color: #DCDFE4; background: {{surface}}; }
-- QDialog#TillApprovalSetupEntry QTabWidget#tabs::pane { background: {{surface}}; border: 1px solid {{border}}; border-radius: 6px; top: -1px; }
-- QDialog#TillApprovalSetupEntry QTabWidget#tabs > QWidget,
-- QDialog#TillApprovalSetupEntry QTabWidget#tabs QStackedWidget > QWidget { background: {{surface}}; }
-- QDialog#TillApprovalSetupEntry QTabWidget#tabs QTabBar::tab { padding: 8px 22px; margin-right: 4px; border: 1px solid {{border}}; border-bottom: none; border-top-left-radius: 6px; border-top-right-radius: 6px; background: {{surface.alt}}; color: {{text.muted}}; }
-- QDialog#TillApprovalSetupEntry QTabWidget#tabs QTabBar::tab:selected { background: {{surface}}; color: {{text}}; font-weight: bold; border-top: 3px solid {{primary}}; }
-- QDialog#TillApprovalSetupEntry QPushButton[nexRole="danger"] { color: {{danger}}; border: 1px solid {{danger}}; background: {{surface}}; }
-- QDialog#TillApprovalSetupEntry QPushButton[nexRole="danger"]:disabled { color: #E3A3A8; border-color: #F1C9CC; }
--
-- /* ExpenseVoucherEntry — Expense Voucher (ExpV, menu 277): lines vs tenders,
--    GST bill panel, the server's validate shown as is. Mockup
--    share/till/till_expense_voucher_ui_mockup.png. */
-- QDialog#ExpenseVoucherEntry,
-- QWidget QDialog#ExpenseVoucherEntry,
-- QDialog#ExpenseVoucherEntry QDialog { background-color: {{surface.alt}}; }
-- QDialog#ExpenseVoucherEntry QFrame[nexRole="card"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 8px; }
-- QDialog#ExpenseVoucherEntry QFrame[nexRole="card"] QLabel { background: transparent; }
-- QDialog#ExpenseVoucherEntry QLabel[nexRole="title"] { font-size: 20px; font-weight: bold; color: {{text}}; }
-- QDialog#ExpenseVoucherEntry QLabel[nexRole="muted"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#ExpenseVoucherEntry QLabel[nexRole="strong"] { font-weight: bold; color: {{text}}; }
-- QDialog#ExpenseVoucherEntry QLabel[nexRole="strong"][nexTone="success"] { color: {{success}}; }
-- QDialog#ExpenseVoucherEntry QLabel[nexRole="strong"][nexTone="danger"] { color: {{danger}}; }
-- QDialog#ExpenseVoucherEntry QLabel[nexRole="cap"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#ExpenseVoucherEntry QLabel[nexRole="code"] { color: {{text.muted}}; font-family: "DejaVu Sans Mono", "Consolas", monospace; font-size: 11px; }
-- QDialog#ExpenseVoucherEntry QLabel[nexRole="formCap"] { color: {{primary}}; font-weight: bold; font-size: 12px; padding: 6px 0 5px 0; border: 0px solid {{border}}; border-bottom-width: 1px; }
-- QDialog#ExpenseVoucherEntry QLabel[nexRole="figure"] { font-size: 15px; font-weight: bold; color: {{text}}; }
-- QDialog#ExpenseVoucherEntry QLabel[nexRole="figure"][nexTone="success"] { color: {{success}}; }
-- QDialog#ExpenseVoucherEntry QLabel[nexRole="figure"][nexTone="danger"] { color: {{danger}}; }
-- QDialog#ExpenseVoucherEntry QLabel[nexRole="pill"] { background: {{surface.alt}}; color: {{text.muted}}; font-size: 10px; font-weight: bold; padding: 3px 10px; border-radius: 9px; }
-- QDialog#ExpenseVoucherEntry QLabel[nexRole="pill"][nexTone="warning"] { background: #FEF3C7; color: #B45309; }
-- QDialog#ExpenseVoucherEntry QLabel[nexRole="pill"][nexTone="success"] { background: {{success.bg}}; color: {{success}}; }
-- QDialog#ExpenseVoucherEntry QLabel[nexRole="pill"][nexTone="danger"] { background: {{danger.bg}}; color: {{danger}}; }
-- QDialog#ExpenseVoucherEntry QLabel[nexRole="pill"][nexTone="info"] { background: {{info}}; color: {{on.primary}}; }
-- QDialog#ExpenseVoucherEntry QFrame#frameApproval QLabel[nexRole="pill"] { background: #C2410C; color: {{on.primary}}; }
-- QDialog#ExpenseVoucherEntry QFrame[nexRole="strip"] { background: #F8FAFC; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#ExpenseVoucherEntry QFrame[nexRole="strip"] QLabel#lblMoneyDot { color: {{success}}; }
-- QDialog#ExpenseVoucherEntry QFrame[nexRole="facts"] { background: #F8FAFC; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#ExpenseVoucherEntry QFrame[nexRole="facts"] QLabel[nexRole="factValue"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 3px; padding: 3px 8px; color: {{text.muted}}; }
-- QDialog#ExpenseVoucherEntry QFrame[nexRole="gst"] { background: #EFF6FF; border: 1px solid #BFDBFE; border-radius: 6px; }
-- QDialog#ExpenseVoucherEntry QFrame[nexRole="gst"] QLabel { background: transparent; }
-- QDialog#ExpenseVoucherEntry QFrame[nexRole="balance"] { background: #F8FAFC; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#ExpenseVoucherEntry QFrame[nexRole="balance"][nexTone="success"] { background: #F0FDF4; border-color: #BBF7D0; }
-- QDialog#ExpenseVoucherEntry QFrame[nexRole="balance"][nexTone="danger"] { background: #FEF2F2; border-color: #FECACA; }
-- QDialog#ExpenseVoucherEntry QFrame[nexRole="info"] { background: #F8FAFC; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#ExpenseVoucherEntry QFrame[nexRole="approval"] { background: #FFFBEB; border: 1px solid #F5D78E; border-radius: 6px; }
-- QDialog#ExpenseVoucherEntry QFrame[nexRole="approval"] QLabel#lblApprovalCode { color: #B45309; font-weight: bold; }
-- QDialog#ExpenseVoucherEntry QFrame[nexRole="approval"] QLabel#valApprovalAmount { color: #B45309; font-weight: bold; }
-- QDialog#ExpenseVoucherEntry QLabel[nexRole="refusals"] { background: {{danger.bg}}; color: {{danger}}; border: 1px solid #FECACA; border-radius: 4px; padding: 7px 12px; }
-- QDialog#ExpenseVoucherEntry QLabel[nexRole="legSide"] { color: {{primary}}; font-family: "DejaVu Sans Mono", "Consolas", monospace; font-weight: bold; }
-- QDialog#ExpenseVoucherEntry QTableWidget { border: 1px solid #CBD0D7; gridline-color: #DCDFE4; background: {{surface}}; }
-- QDialog#ExpenseVoucherEntry QTableWidget QComboBox,
-- QDialog#ExpenseVoucherEntry QTableWidget QLineEdit,
-- QDialog#ExpenseVoucherEntry QTableWidget QDoubleSpinBox { margin: 2px 3px; }
-- QDialog#ExpenseVoucherEntry QPushButton[nexRole="danger"] { color: {{danger}}; border: 1px solid {{danger}}; background: {{surface}}; }
-- QDialog#ExpenseVoucherEntry QPushButton#btnSaveDraft,
-- QDialog#ExpenseVoucherEntry QPushButton#btnPost,
-- QDialog#ExpenseVoucherEntry QPushButton#btnNew { min-width: 120px; padding: 6px 16px; font-weight: bold; }
--
-- /* SettlementReconciliationEntry — Settlement Reconciliation (menu 278): payouts
--    matched to tender rows, the exceptions, one TSet per payout. Mockups
--    share/till/till_settlement_{match,exceptions,import}_ui_mockup.png. */
-- QDialog#SettlementReconciliationEntry,
-- QWidget QDialog#SettlementReconciliationEntry,
-- QDialog#SettlementReconciliationEntry QDialog { background-color: {{surface.alt}}; }
-- QDialog#SettlementReconciliationEntry QLabel[nexRole="title"] { font-size: 22px; font-weight: bold; color: {{text}}; }
-- QDialog#SettlementReconciliationEntry QLabel[nexRole="muted"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#SettlementReconciliationEntry QLabel[nexRole="sectionCap"] { color: {{primary}}; font-weight: bold; font-size: 12px; }
-- QDialog#SettlementReconciliationEntry QLabel[nexRole="code"] { color: {{text.muted}}; font-family: "DejaVu Sans Mono", "Consolas", monospace; font-size: 11px; }
-- QDialog#SettlementReconciliationEntry QLabel[nexRole="cap"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#SettlementReconciliationEntry QFrame[nexRole="facts"] { background: #F8FAFC; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#SettlementReconciliationEntry QFrame[nexRole="facts"] QLabel { background: transparent; border: none; font-weight: bold; }
-- QDialog#SettlementReconciliationEntry QFrame[nexRole="facts"] QLabel[nexRole="cap"],
-- QDialog#SettlementReconciliationEntry QFrame[nexRole="facts"] QLabel[nexRole="muted"] { font-weight: normal; }
-- QDialog#SettlementReconciliationEntry QFrame[nexRole="facts"] QLabel#valNet[nexTone="success"] { color: {{success}}; }
-- QDialog#SettlementReconciliationEntry QFrame[nexRole="panel"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#SettlementReconciliationEntry QFrame[nexRole="panel"] QLabel { background: transparent; border: none; }
-- QDialog#SettlementReconciliationEntry QFrame[nexRole="suggest"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#SettlementReconciliationEntry QFrame[nexRole="suggest"][nexTone="warning"] { background: #FFFBEB; border: 2px solid #F5D78E; }
-- QDialog#SettlementReconciliationEntry QFrame[nexRole="suggest"][nexTone="danger"] { background: #FEF2F2; border: 1px solid #FECACA; }
-- QDialog#SettlementReconciliationEntry QFrame[nexRole="suggest"] QLabel { background: transparent; border: none; }
-- QDialog#SettlementReconciliationEntry QLabel[nexRole="suggestCap"] { color: #B45309; font-weight: bold; }
-- QDialog#SettlementReconciliationEntry QLabel[nexRole="why"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 4px; padding: 6px 10px; color: {{success}}; }
-- QDialog#SettlementReconciliationEntry QPushButton[nexRole="chip"] { border: 1px solid {{border}}; border-radius: 12px; padding: 3px 12px; background: {{surface.alt}}; color: {{text.muted}}; min-width: 0px; }
-- QDialog#SettlementReconciliationEntry QPushButton[nexRole="chip"]:checked { background: {{primary.soft}}; color: {{primary}}; border-color: {{primary.soft.border}}; font-weight: bold; }
-- QDialog#SettlementReconciliationEntry QPushButton[nexRole="danger"] { color: {{danger}}; border: 1px solid {{danger}}; background: {{surface}}; }
-- QDialog#SettlementReconciliationEntry QPushButton[nexRole="danger"]:disabled { color: #E3A3A8; border-color: #F1C9CC; }
-- QDialog#SettlementReconciliationEntry QTableWidget { border: 1px solid #CBD0D7; gridline-color: #DCDFE4; background: {{surface}}; }
-- QDialog#SettlementReconciliationEntry QTabWidget#tabs::pane { background: {{surface}}; border: 1px solid {{border}}; border-radius: 6px; top: -1px; }
-- QDialog#SettlementReconciliationEntry QTabWidget#tabs > QWidget,
-- QDialog#SettlementReconciliationEntry QTabWidget#tabs QStackedWidget > QWidget { background: {{surface}}; }
-- QDialog#SettlementReconciliationEntry QTabWidget#tabs QTabBar::tab { padding: 8px 20px; margin-right: 4px; border: 1px solid {{border}}; border-bottom: none; border-top-left-radius: 6px; border-top-right-radius: 6px; background: {{surface.alt}}; color: {{text.muted}}; }
-- QDialog#SettlementReconciliationEntry QTabWidget#tabs QTabBar::tab:selected { background: {{surface}}; color: {{text}}; font-weight: bold; border-top: 3px solid {{primary}}; }
--
-- /* SettlementImportDialog / SettlementFormatDialog — the import and the column map. */
-- QDialog#SettlementImportDialog,
-- QDialog#SettlementFormatDialog { background-color: {{surface}}; }
-- QDialog#SettlementImportDialog QLabel[nexRole="dlgTitle"],
-- QDialog#SettlementFormatDialog QLabel[nexRole="dlgTitle"] { font-size: 18px; font-weight: bold; color: {{text}}; }
-- QDialog#SettlementImportDialog QLabel[nexRole="muted"],
-- QDialog#SettlementFormatDialog QLabel[nexRole="muted"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#SettlementImportDialog QLabel[nexRole="formCap"],
-- QDialog#SettlementFormatDialog QLabel[nexRole="formCap"] { color: {{primary}}; font-weight: bold; font-size: 12px; padding: 6px 0 5px 0; border: 0px solid {{border}}; border-bottom-width: 1px; }
-- QDialog#SettlementImportDialog QFrame[nexRole="facts"] { background: #F8FAFC; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#SettlementImportDialog QFrame[nexRole="facts"] QLabel { background: transparent; border: none; font-weight: bold; }
-- QDialog#SettlementImportDialog QFrame[nexRole="facts"] QLabel[nexRole="cap"] { color: {{text.muted}}; font-size: 11px; font-weight: normal; }
-- QDialog#SettlementFormatDialog QLabel[nexRole="problems"] { color: {{danger}}; }
-- QDialog#SettlementFormatDialog QTableWidget { border: 1px solid #CBD0D7; gridline-color: #DCDFE4; background: {{surface}}; }
--
-- /* TillSlipCheckDialog — Slip check (from the Session Cockpit): a card
--    terminal's rows ticked against the paper slips. Mockup
--    share/till/till_slip_check_ui_mockup.png. */
-- QDialog#TillSlipCheckDialog,
-- QWidget QDialog#TillSlipCheckDialog,
-- QDialog#TillSlipCheckDialog QDialog { background-color: {{surface.alt}}; }
-- QDialog#TillSlipCheckDialog QLabel[nexRole="title"] { font-size: 20px; font-weight: bold; color: {{text}}; }
-- QDialog#TillSlipCheckDialog QLabel[nexRole="muted"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#TillSlipCheckDialog QLabel[nexRole="strong"] { font-weight: bold; color: {{text}}; }
-- QDialog#TillSlipCheckDialog QLabel[nexRole="cap"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#TillSlipCheckDialog QFrame[nexRole="facts"] { background: #F8FAFC; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#TillSlipCheckDialog QFrame[nexRole="facts"] QLabel { background: transparent; border: none; }
-- QDialog#TillSlipCheckDialog QFrame[nexRole="facts"] QLabel[nexRole="factValue"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 3px; padding: 3px 8px; color: {{text}}; }
-- QDialog#TillSlipCheckDialog QFrame[nexRole="facts"] QLabel[nexRole="factValue"][nexTone="danger"] { border: 2px solid {{danger}}; color: {{danger}}; font-weight: bold; }
-- QDialog#TillSlipCheckDialog QFrame[nexRole="facts"] QLabel[nexRole="code"] { background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 3px; padding: 3px 8px; color: {{text.muted}}; font-family: "DejaVu Sans Mono", "Consolas", monospace; font-size: 11px; }
-- QDialog#TillSlipCheckDialog QFrame[nexRole="panel"] { background: #F8FAFC; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#TillSlipCheckDialog QFrame[nexRole="panel"] QLabel { background: transparent; border: none; }
-- QDialog#TillSlipCheckDialog QFrame[nexRole="panel"] QLabel[nexTone="danger"] { color: {{danger}}; }
-- QDialog#TillSlipCheckDialog QFrame[nexRole="approval"] { background: #FFFBEB; border: 1px solid #F5D78E; border-radius: 6px; }
-- QDialog#TillSlipCheckDialog QFrame[nexRole="approval"] QLabel { background: transparent; border: none; }
-- QDialog#TillSlipCheckDialog QFrame[nexRole="approval"] QLabel[nexRole="pill"] { background: #C2410C; color: {{on.primary}}; font-size: 10px; font-weight: bold; padding: 2px 8px; border-radius: 9px; }
-- QDialog#TillSlipCheckDialog QFrame[nexRole="approval"] QLabel#lblApprovalCode { color: {{warning}}; font-weight: bold; font-family: "DejaVu Sans Mono", "Consolas", monospace; }
-- QDialog#TillSlipCheckDialog QFrame[nexRole="approval"] QLabel#valApprovalAmount { color: #C2410C; font-weight: bold; }
-- QDialog#TillSlipCheckDialog QFrame[nexRole="approval"] QLabel[nexRole="muted"] { color: #92400E; font-size: 11px; }
-- QDialog#TillSlipCheckDialog QTableWidget { border: 1px solid #CBD0D7; gridline-color: #DCDFE4; background: {{surface}}; }
-- QDialog#TillSlipCheckDialog QHeaderView::section { background: #E2E5EA; color: {{text}}; font-weight: bold; border: none; border-right: 1px solid #CBD0D7; border-bottom: 1px solid #CBD0D7; padding: 5px 8px; }
-- QDialog#TillSlipCheckDialog QPushButton { min-width: 110px; padding: 6px 14px; font-weight: bold; }
-- QDialog#TillSlipCheckDialog QPushButton#btnAddSlip,
-- QDialog#TillSlipCheckDialog QPushButton#btnRemoveSlip { min-width: 80px; font-weight: normal; }
--
-- /* ── Part C: shared widgets (sweep step 2) ──────────────────────────────
--    Every rule here used to be a setStyleSheet() call on the widget. Each
--    selector carries an id, role or tone so it out-ranks Part A's generic
--    rules (QPushButton:focus, QLineEdit:focus, ...) the way the widget-level
--    sheet used to. */
--
-- /* v87: AppMessage, every colour is the theme's (owner 26-12-2026). The msgNote rules stand further down. */
-- AppMessage#appMessage QLabel#msgTitle{color:{{text}};font-size:15px;font-weight:bold}
-- AppMessage#appMessage QLabel#msgText{color:{{text}}}
-- AppMessage#appMessage QLabel#msgDetail{color:{{text.muted}};font-size:11px}
-- AppMessage#appMessage[nexTone="warning"] QLabel#msgDetail,AppMessage#appMessage[nexTone="critical"] QLabel#msgDetail{color:{{text}}}
-- AppMessage#appMessage[nexTone="info"],AppMessage#appMessage[nexTone="confirm"]{background-color:{{surface}};border:2px solid {{primary}};border-radius:12px}
-- AppMessage#appMessage[nexTone="info"] QLabel#msgIcon,AppMessage#appMessage[nexTone="confirm"] QLabel#msgIcon{background-color:{{primary}};color:{{surface}};border-radius:20px;font-size:20px;font-weight:bold}
-- AppMessage#appMessage[nexTone="info"] QLabel#msgDivider,AppMessage#appMessage[nexTone="confirm"] QLabel#msgDivider{background-color:{{primary}}}
-- AppMessage#appMessage[nexTone="info"] QPushButton,AppMessage#appMessage[nexTone="confirm"] QPushButton{background-color:{{surface}};color:{{primary}};border:2px solid {{primary}};border-radius:6px;font-size:13px;font-weight:bold}
-- AppMessage#appMessage[nexTone="info"] QPushButton:hover,AppMessage#appMessage[nexTone="confirm"] QPushButton:hover,AppMessage#appMessage[nexTone="info"] QPushButton:focus,AppMessage#appMessage[nexTone="confirm"] QPushButton:focus{background-color:{{primary.soft}}}
-- AppMessage#appMessage[nexTone="info"] QPushButton:default,AppMessage#appMessage[nexTone="confirm"] QPushButton:default{background-color:{{primary}};color:{{surface}}}
-- AppMessage#appMessage[nexTone="info"] QPushButton:default:hover,AppMessage#appMessage[nexTone="confirm"] QPushButton:default:hover,AppMessage#appMessage[nexTone="info"] QPushButton:pressed,AppMessage#appMessage[nexTone="confirm"] QPushButton:pressed{background-color:{{primary.hover}};color:{{surface}};border-color:{{primary.hover}}}
-- AppMessage#appMessage[nexTone="warning"]{background-color:{{warning.bg}};border:2px solid {{warning}};border-radius:12px}
-- AppMessage#appMessage[nexTone="warning"] QLabel#msgIcon{background-color:{{warning}};color:{{surface}};border-radius:20px;font-size:20px;font-weight:bold}
-- AppMessage#appMessage[nexTone="warning"] QLabel#msgDivider{background-color:{{warning}}}
-- AppMessage#appMessage[nexTone="warning"] QPushButton{background-color:{{surface}};color:{{warning}};border:2px solid {{warning}};border-radius:6px;font-size:13px;font-weight:bold}
-- AppMessage#appMessage[nexTone="warning"] QPushButton:hover,AppMessage#appMessage[nexTone="warning"] QPushButton:focus{background-color:{{surface.alt}}}
-- AppMessage#appMessage[nexTone="warning"] QPushButton:default{background-color:{{warning}};color:{{surface}}}
-- AppMessage#appMessage[nexTone="warning"] QPushButton:default:hover,AppMessage#appMessage[nexTone="warning"] QPushButton:pressed{background-color:{{text}};color:{{surface}};border-color:{{text}}}
-- AppMessage#appMessage[nexTone="critical"]{background-color:{{danger.bg}};border:2px solid {{danger}};border-radius:12px}
-- AppMessage#appMessage[nexTone="critical"] QLabel#msgIcon{background-color:{{danger}};color:{{surface}};border-radius:20px;font-size:20px;font-weight:bold}
-- AppMessage#appMessage[nexTone="critical"] QLabel#msgDivider{background-color:{{danger}}}
-- AppMessage#appMessage[nexTone="critical"] QPushButton{background-color:{{surface}};color:{{danger}};border:2px solid {{danger}};border-radius:6px;font-size:13px;font-weight:bold}
-- AppMessage#appMessage[nexTone="critical"] QPushButton:hover,AppMessage#appMessage[nexTone="critical"] QPushButton:focus{background-color:{{surface.alt}}}
-- AppMessage#appMessage[nexTone="critical"] QPushButton:default{background-color:{{danger}};color:{{surface}}}
-- AppMessage#appMessage[nexTone="critical"] QPushButton:default:hover,AppMessage#appMessage[nexTone="critical"] QPushButton:pressed{background-color:{{text}};color:{{surface}};border-color:{{text}}}
-- AppMessage#appMessage QComboBox#msgPreset,AppMessage#appMessage QLineEdit#msgInput{background-color:{{surface}};color:{{text}};border:2px solid {{primary}};border-radius:6px;padding:6px 8px;font-size:13px}
-- AppMessage#appMessage QLineEdit#msgInput:read-only{background-color:{{surface.alt}};color:{{text}};border-color:{{border}}}
-- AppMessage#appMessage QPushButton:disabled,AppMessage#appMessage QPushButton:default:disabled{background-color:{{surface.alt}};color:{{text.muted}};border:2px solid {{border}}}
--
-- /* Status badges (NexWarningStrip; TxnBadgePalette buckets, its computed colours) */
-- QLabel[nexRole="badgePill"][nexBadge="neutral"] { background: #ececec; color: #565656; border-radius: 7px; padding: 1px 8px; font-weight: 600; font-size: 10px; }
-- QLabel[nexRole="badgeText"][nexBadge="neutral"] { color: #565656; font-weight: 600; }
-- QLabel[nexRole="badgeHead"][nexBadge="neutral"] { background: #ececec; color: #565656; border-radius: 6px; padding: 6px 10px; font-weight: 600; }
-- QLabel[nexRole="badgePill"][nexBadge="progress"] { background: #e5ecf3; color: #20528c; border-radius: 7px; padding: 1px 8px; font-weight: 600; font-size: 10px; }
-- QLabel[nexRole="badgeText"][nexBadge="progress"] { color: #20528c; font-weight: 600; }
-- QLabel[nexRole="badgeHead"][nexBadge="progress"] { background: #e5ecf3; color: #20528c; border-radius: 6px; padding: 6px 10px; font-weight: 600; }
-- QLabel[nexRole="badgePill"][nexBadge="success"] { background: #e5f3ea; color: #208c48; border-radius: 7px; padding: 1px 8px; font-weight: 600; font-size: 10px; }
-- QLabel[nexRole="badgeText"][nexBadge="success"] { color: #208c48; font-weight: 600; }
-- QLabel[nexRole="badgeHead"][nexBadge="success"] { background: #e5f3ea; color: #208c48; border-radius: 6px; padding: 6px 10px; font-weight: 600; }
-- QLabel[nexRole="badgePill"][nexBadge="warning"] { background: #f3eee5; color: #8c6420; border-radius: 7px; padding: 1px 8px; font-weight: 600; font-size: 10px; }
-- QLabel[nexRole="badgeText"][nexBadge="warning"] { color: #8c6420; font-weight: 600; }
-- QLabel[nexRole="badgeHead"][nexBadge="warning"] { background: #f3eee5; color: #8c6420; border-radius: 6px; padding: 6px 10px; font-weight: 600; }
-- QLabel[nexRole="badgePill"][nexBadge="danger"] { background: #f3e6e5; color: #8c2420; border-radius: 7px; padding: 1px 8px; font-weight: 600; font-size: 10px; }
-- QLabel[nexRole="badgeText"][nexBadge="danger"] { color: #8c2420; font-weight: 600; }
-- QLabel[nexRole="badgeHead"][nexBadge="danger"] { background: #f3e6e5; color: #8c2420; border-radius: 6px; padding: 6px 10px; font-weight: 600; }
-- QLabel[nexRole="badgePill"][nexBadge="locked"] { background: #e9ebef; color: #424f6a; border-radius: 7px; padding: 1px 8px; font-weight: 600; font-size: 10px; }
-- QLabel[nexRole="badgeText"][nexBadge="locked"] { color: #424f6a; font-weight: 600; }
-- QLabel[nexRole="badgeHead"][nexBadge="locked"] { background: #e9ebef; color: #424f6a; border-radius: 6px; padding: 6px 10px; font-weight: 600; }
-- QLabel[nexRole="noteCode"] { font-family: monospace; font-size: 10px; }
-- QLabel[nexRole="noteHint"] { color: {{text.muted}}; font-size: 10px; } /* v77 (TR-02): the colour is now its token, the same value in every theme */
--
-- /* Captions and hints (master lists, transaction lists) */
-- QLabel[nexRole="caption"] { font-weight: 600; }
-- QLabel[nexRole="hintBar"] { color: #666; padding: 2px 4px; }
-- QFrame[nexRole="toolbarRule"] { color: #e0e0e8; }
--
-- /* Pager buttons (NexCrudMasterPage); the current page is nexTone="active" */
-- QPushButton[nexRole="pager"] {
--     background: #fff; color: #444; padding: 0px;
--     border: 1px solid #e0e0e8; border-radius: 5px;
--     font-size: 13px;
--     padding: 0; margin: 0;
--     min-width: 32px; max-width: 32px; min-height: 32px; max-height: 32px;
-- }
-- QPushButton[nexRole="pager"]:hover { background: #f5f5fa; border-color: #8b1a1a; color: #8b1a1a; }
-- QPushButton[nexRole="pager"][nexTone="active"],
-- QPushButton[nexRole="pager"][nexTone="active"]:hover {
--     background: #8b1a1a; color: #fff;
--     border: 1px solid #8b1a1a; border-radius: 5px;
--     font-size: 13px; font-weight: 700;
-- }
--
-- /* Multi-select dropdown: the token frame and its chips */
-- QFrame#nexTokenFrame { border: 1px solid #E5E7EB; background: #FFFFFF; }
-- QFrame#nexTokenFrame QLineEdit { border: none; background: transparent; }
-- QFrame#nexChip { background: #EFF6FF; border: 1px solid #BFDBFE; border-radius: 6px; }
-- QFrame#nexChip QLabel { background: transparent; color: #1E3A8A; }
-- QFrame#nexChip QPushButton { border: none; background: transparent; padding: 0px; color: #1E3A8A; font-weight: bold; }
-- QFrame#nexChip QPushButton:hover { color: {{primary}}; }
--
-- /* Dropdown's arrow button */
-- QToolButton#nexDropButton {
--     width: 28px;
--     border: none;
--     border-left: 1px solid #E5E7EB;
--     border-top-right-radius: 8px;
--     border-bottom-right-radius: 8px;
--     background-color: transparent;
--     padding: 0px;
-- }
-- QToolButton#nexDropButton:hover { background-color: #F8FAFC; }
-- QToolButton#nexDropButton:pressed { background-color: #F1F5F9; }
--
-- /* Grid header right-click menu (NexTable) */
-- QMenu#nexHeaderMenu::item { padding: 5px; border-left: 0px solid #dfdfdf; }
-- QMenu#nexHeaderMenu::item:selected { border: 1px solid white; }
--
-- /* Popup picker window */
-- NexPopupWindow { border: 1px solid gray; }
-- NexPopupWindow QLineEdit#popupSearch { border: 1px solid black; padding: 1px; }
--
-- /* CRUD form section heading + rule */
-- QLabel#sectionHeading { color: #2563EB; font-weight: bold; letter-spacing: 0.3px; }
-- QFrame#sectionRule { color: #E5E7EB; }
--
-- /* Fetch line-edit and combo clear buttons */
-- QToolButton#fetchButton { border: none; background: transparent; padding: 0px; color: black; }
-- QToolButton#fetchButton:hover { color: #991B1E; }
-- QToolButton#fetchButton:pressed { color: #5F0D0F; }
-- QToolButton#fetchButton:disabled { color: #CBD5E1; }
-- QToolButton#comboClear { border: none; background: transparent; color: #94A3B8; font-size: 11px; font-weight: bold; }
-- QToolButton#comboClear:hover { color: {{primary}}; }
-- QToolButton#comboClear:pressed { color: #5F0D0F; }
--
-- /* Image field */
-- QLabel#imgThumb { border: 1px solid #E5E7EB; border-radius: 4px; background: #FFFFFF; }
-- /* v78 (B1): folded into its role (roles-kit/build_batch.py): QLabel#lblImageHint */
--
-- /* Transport band (title / hint, by state) */
-- QLabel#bandTitle { font-weight: bold; color: #444; }
-- QLabel#bandTitle[nexTone="danger"] { color: #c01c28; }
-- QLabel#bandHint { color: #666; font-size: 11px; }
-- QLabel#bandHint[nexTone="info"] { color: #1a5fb4; }
-- QLabel#bandHint[nexTone="danger"] { color: #c01c28; font-weight: bold; }
--
-- /* Party adjustment panel */
-- /* v78 (B1): folded into its role (roles-kit/build_batch.py): QLabel#adjustHeading */
-- QLabel#adjustTotal { font: 12pt; padding: 2px 6px; font-weight: bold; color: white; border-radius: 3px; background: #8E24AA; }
-- QLabel#adjustHint { color: #616161; }
--
-- /* Shipping dialog (was its .ui sheet) + its state strip */
-- QDialog#TxnShippingDialog[nexRole="shipping"] { background-color: #FBF2F2; }
-- QDialog#TxnShippingDialog[nexRole="shipping"] QGroupBox { border: 1px solid #E5D5D5; border-radius: 8px; margin-top: 10px; padding: 8px 6px 6px 6px; }
-- QDialog#TxnShippingDialog[nexRole="shipping"] QGroupBox::title { subcontrol-origin: margin; subcontrol-position: top left; left: 10px; padding: 0 4px; color: #2563EB; font-weight: bold; }
-- QDialog#TxnShippingDialog[nexRole="shipping"] QLineEdit[readOnly="true"] { background: #F3F4F6; color: #374151; }
-- /* v78 (B1): folded into its role (roles-kit/build_batch.py): QDialog#TxnShippingDialog[nexRole="shipping"] QLabel#lblFromNote */
-- QLabel#lblState[nexTone="required"] { background: #FEE2E2; color: #991B1B; border: 1px solid #FCA5A5; border-radius: 4px; padding: 4px 8px; font-weight: bold; }
-- QLabel#lblState[nexTone="declared"] { background: #DBEAFE; color: #1E40AF; border: 1px solid #93C5FD; border-radius: 4px; padding: 4px 8px; }
-- QLabel#lblState[nexTone="posted"]   { background: #FEF3C7; color: #92400E; border: 1px solid #FCD34D; border-radius: 4px; padding: 4px 8px; }
-- QLabel#lblState[nexTone="readonly"] { background: #F3F4F6; color: #374151; border: 1px solid #D1D5DB; border-radius: 4px; padding: 4px 8px; }
--
-- /* OLD-BUILD COMPAT (remove one version after every PC runs the new build). An old NexERP build's login
--    (loginCard / inputBox fields / dateCard, before design B) on v75 looks exactly as on v74: v74's 17
--    login rules, copied byte for byte from the live v74 template (15-12, the UI-batch review's S1), with
--    v74's own colour literals: these are v74 rules, not the login block. The new login, below, puts every
--    rule under QFrame#frameSignIn / QFrame#framePanelHost (only the new login has them): an old build
--    never matches it, and on the new login each of its rules outranks these. */
-- QWidget#LoginWindow{background:#f4f8ff;font-family:"Noto Sans", "Segoe UI", Arial;color:#0f172a}
-- QWidget#LoginWindow QFrame#loginCard{background:#ffffff;border:1px solid #dce5f2;border-radius:16px}
-- QWidget#LoginWindow QLabel#lblWelcome{font-size:20px;font-weight:800;color:#101828}
-- QWidget#LoginWindow QLabel#lblSubTitle{font-size:11px;color:#667085}
-- QWidget#LoginWindow QLabel.formLabel{font-size:10px;font-weight:700;color:#111827}
-- QWidget#LoginWindow QFrame.inputBox{background:#ffffff;border:1px solid #d5deea;border-radius:6px}
-- QWidget#LoginWindow QFrame.inputBox:focus-within{border:1px solid #2563eb}
-- QWidget#LoginWindow QLineEdit{border:none;background:transparent;font-size:12px;color:#111827;padding:0px}
-- QWidget#LoginWindow QLineEdit::placeholder{color:#8b96a8}
-- QWidget#LoginWindow QPushButton#btnLogin{background:#1f67e8;color:white;border:none;border-radius:6px;font-size:16px;font-weight:800}
-- QWidget#LoginWindow QPushButton#btnLogin:hover{background:#185bd4}
-- QWidget#LoginWindow QPushButton#btnLogin:pressed{background:#164eb7}
-- QWidget#LoginWindow QFrame#dateCard{background:#f1f6ff;border:none;border-radius:8px}
-- QWidget#LoginWindow QLabel#lblDate{font-size:13px;font-weight:800;color:#111827}
-- QWidget#LoginWindow QLabel#lblTime{font-size:23px;font-weight:900;color:#07377f}
-- QWidget#LoginWindow QLabel#lblAmPm{font-size:13px;font-weight:800;color:#1f67e8}
-- QWidget#LoginWindow QLabel#lblProductive{font-size:10px;color:#717b8c}
--
-- /* Login window, design B "Modules" (owner 2026-12-15: login-mockups-2026-12-15/login_B_maroon_640x480.png; NexERP
--    src/core/auth/loginwindow.ui), scoped by its id. Replaces the 2026-12-14 login rules in place. A fixed 640 x 480
--    window: the sign-in form on plain white at the left (no card, underlined fields), and on the right an inset, rounded
--    panel in the theme's own colour (primary, deepening to primary.hover) with the clock, six module tiles (decoration
--    only) and the tagline. Tokens only, so it follows the theme: before a login, the last company's on this PC, else
--    /app-themes/bootstrap's default. The panel's translucent tiles, the darker far corner and the faint rings
--    (login_rings.svg) are white / black veils, a lighten or a darken that works on any theme's colour, never a brand
--    colour (as on the DARK menu bar).
--    The focused field: LoginWindow sets [nexTone="focus"] on its label and on its underline (a style sheet has no
--    :focus-within). The line icons take the colours of the qproperty-* below; LoginWindow tints them.
--    OLD BUILDS (15-12 evening, S1 follow-up): an old NexERP build's login shares names with this one (the root,
--    lblWelcome, lblSubTitle, lblDate, lblTime, btnLogin, the QLineEdits), and v75 keeps v74's login rules for it
--    (build_v75.py, the OLD-BUILD COMPAT part). So every rule here sits under one of the two frames only this login
--    has, QFrame#frameSignIn (the form) or QFrame#framePanelHost (the panel): an old build never matches them and
--    keeps exactly v74's look, while here each rule outranks v74's (one id more). The root's own rule sets only this
--    class's qproperty-* (an old build has none of these properties; Qt skips them with a warning); the background,
--    font and colour are the two frames', which fill the window (layoutRoot: no margins, no spacing). */
-- QWidget#LoginWindow { qproperty-iconTint: {{text.muted}}; qproperty-iconFocusTint: {{primary}}; qproperty-panelIconTint: {{on.primary}}; qproperty-buttonShadowTint: {{primary}}; }
-- QWidget#LoginWindow QFrame#frameSignIn,
-- QWidget#LoginWindow QFrame#framePanelHost { background: {{surface}}; border: none; font-family: "Inter", "Noto Sans", "Segoe UI"; color: {{text}}; }
-- QWidget#LoginWindow QFrame#frameSignIn QLabel,
-- QWidget#LoginWindow QFrame#framePanelHost QLabel { background: transparent; }
--
-- /* The form, on white */
-- QWidget#LoginWindow QFrame#frameSignIn QLabel#lblBrandLogo { background: {{primary}}; color: {{on.primary}}; border-radius: 10px; font-size: 13px; font-weight: 700; }
-- QWidget#LoginWindow QFrame#frameSignIn QLabel#lblBrandName { color: {{text}}; font-size: 16px; font-weight: 700; letter-spacing: -0.3px; }
-- QWidget#LoginWindow QFrame#frameSignIn QLabel#lblWelcome { color: {{text}}; font-size: 25px; font-weight: 700; letter-spacing: -0.8px; }
-- QWidget#LoginWindow QFrame#frameSignIn QLabel#lblSubTitle { color: {{text.muted}}; font-size: 13px; letter-spacing: -0.2px; }
-- QWidget#LoginWindow QFrame#frameSignIn QLabel[nexRole="loginFieldLabel"] { color: {{text.muted}}; font-size: 11px; font-weight: 600; letter-spacing: 0.4px; }
-- QWidget#LoginWindow QFrame#frameSignIn QLabel[nexRole="loginFieldLabel"][nexTone="focus"] { color: {{primary}}; }
-- QWidget#LoginWindow QFrame#frameSignIn QFrame[nexRole="loginFieldLine"] { background: transparent; border: none; border-bottom: 2px solid {{border}}; }
-- QWidget#LoginWindow QFrame#frameSignIn QFrame[nexRole="loginFieldLine"][nexTone="focus"] { border-bottom: 2px solid {{primary}}; }
-- QWidget#LoginWindow QFrame#frameSignIn QLineEdit { border: none; background: transparent; color: {{text}}; font-size: 14px; padding: 0px; selection-background-color: {{primary.soft.border}}; selection-color: {{text}}; }
-- QWidget#LoginWindow QFrame#frameSignIn QPushButton#btnLogin { background: {{primary}}; color: {{on.primary}}; border: none; border-radius: 10px; font-size: 14px; font-weight: 600; }
-- QWidget#LoginWindow QFrame#frameSignIn QPushButton#btnLogin:hover,
-- QWidget#LoginWindow QFrame#frameSignIn QPushButton#btnLogin:pressed { background: {{primary.hover}}; }
-- QWidget#LoginWindow QFrame#frameSignIn QPushButton#btnLogin:focus { border: 2px solid {{primary.soft.border}}; }
-- QWidget#LoginWindow QFrame#frameSignIn QPushButton#btnLogin:disabled { background: {{primary.hover}}; color: {{primary.soft.border}}; }
-- QWidget#LoginWindow QFrame#frameSignIn QLabel#lblCopyright,
-- QWidget#LoginWindow QFrame#frameSignIn QLabel#lblVersion { color: {{text.muted}}; font-size: 11px; }
--
-- /* The panel: the theme's colour, a black veil deepening its far corner, the faint rings at the top right */
-- QWidget#LoginWindow QFrame#framePanelHost QFrame#frameBrandPanel { border: none; border-radius: 18px; background-color: qlineargradient(x1: 0, y1: 0, x2: 0.47, y2: 1.21, stop: 0 {{primary}}, stop: 0.7 {{primary.hover}}, stop: 1 {{primary.hover}}); }
-- QWidget#LoginWindow QFrame#framePanelHost QFrame#frameBrandShade { border: none; border-radius: 18px; background-color: qlineargradient(x1: 0, y1: 0, x2: 0.47, y2: 1.21, stop: 0 rgba(0, 0, 0, 0), stop: 0.7 rgba(0, 0, 0, 0), stop: 1 rgba(0, 0, 0, 72)); background-image: url(:/resources/assets/icons/login_rings.svg); background-position: top right; background-repeat: no-repeat; }
-- QWidget#LoginWindow QFrame#framePanelHost QFrame#frameBrandShade QLabel { color: {{on.primary}}; }
-- QWidget#LoginWindow QFrame#framePanelHost QLabel#lblTime { font-size: 25px; font-weight: 700; letter-spacing: -0.6px; }
-- QWidget#LoginWindow QFrame#framePanelHost QLabel#lblDate { color: {{primary.soft.border}}; font-size: 12px; font-weight: 500; }
-- QWidget#LoginWindow QFrame#framePanelHost QFrame[nexRole="loginTile"] { background: rgba(255, 255, 255, 20); border: 1px solid rgba(255, 255, 255, 36); border-radius: 13px; }
-- QWidget#LoginWindow QFrame#framePanelHost QFrame[nexRole="loginTile"] QLabel { background: transparent; border: none; font-size: 12px; font-weight: 600; }
-- QWidget#LoginWindow QFrame#framePanelHost QFrame#frameBrandRule { background: {{on.primary}}; border: none; border-radius: 1px; }
-- QWidget#LoginWindow QFrame#framePanelHost QLabel#lblBrandTagline { color: {{primary.soft.border}}; font-size: 12px; }
--
-- /* TxnHistoryDialog (shared, src/shared/ui/txn/txn_history_dialog.cpp) — one document's
--    status trail; opened by History / Ctrl+H on every transaction list and entry screen */
-- QDialog#TxnHistoryDialog,
-- QWidget QDialog#TxnHistoryDialog { background-color: #FFFFFF; }
-- /* v78 (B1): folded into its role (roles-kit/build_batch.py): QDialog#TxnHistoryDialog QLabel#lblHistoryTitle */
-- /* v78 (B1): folded into its role (roles-kit/build_batch.py): QDialog#TxnHistoryDialog QLabel#lblHistorySubtitle */
-- QDialog#TxnHistoryDialog QFrame#lineHistoryTitle { border: none; border-top: 1px solid #E5E7EB; max-height: 1px; }
-- QDialog#TxnHistoryDialog QLabel#lblHistorySummary { background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 6px; padding: 8px 12px; color: #374151; font-size: 12px; }
-- QDialog#TxnHistoryDialog QLabel#lblHistoryEmpty { color: #6B7280; font-size: 13px; }
--
-- /* LoyaltyStatusEntry (menu 79, src/modules/sales/report/loyalty_status) — the Loyalty
--    Status report, to share/loyalty/loyalty_status_ui_mockup_*.png. v17 = v16 + this block. */
-- QDialog#LoyaltyStatusEntry,
-- QWidget QDialog#LoyaltyStatusEntry,
-- QDialog#LoyaltyStatusEntry QDialog { background-color: #FFFFFF; }
-- QDialog#LoyaltyStatusEntry QLabel#lblFormTitle { font-size: 20px; font-weight: bold; color: #111827; }
-- QDialog#LoyaltyStatusEntry QLabel#lblSubtitle { color: #6B7280; font-size: 12px; }
-- QDialog#LoyaltyStatusEntry QLabel#lblStatisticalPill { background: #E8EEFC; color: #1D4ED8; font-weight: 600; font-size: 11px; padding: 3px 12px; border-radius: 10px; }
-- QDialog#LoyaltyStatusEntry Line#lineTitle,
-- QDialog#LoyaltyStatusEntry Line#lineTitle * { color: #E5E7EB; }
-- QDialog#LoyaltyStatusEntry QFrame[filterStrip="true"] { background: #FAFAFB; border: 1px solid #E5E7EB; border-radius: 6px; }
-- QDialog#LoyaltyStatusEntry QFrame[filterStrip="true"] QLabel { background: transparent; }
-- QDialog#LoyaltyStatusEntry QFrame[filterBar="true"] { background: #FAFAFB; border: 1px solid #E5E7EB; border-radius: 6px; }
-- QDialog#LoyaltyStatusEntry QFrame[filterBar="true"] QLabel { background: transparent; }
-- QDialog#LoyaltyStatusEntry QLabel[filterSummary="true"] { color: #111827; font-weight: 600; padding-left: 6px; }
-- QDialog#LoyaltyStatusEntry QLabel[cap="true"] { color: #6B7280; }
-- QDialog#LoyaltyStatusEntry QLabel[note="true"] { color: #6B7280; font-size: 11px; }
-- QDialog#LoyaltyStatusEntry QFrame[tile="true"] { background: #FFFFFF; border: 1px solid #E5E7EB; border-radius: 6px; }
-- QDialog#LoyaltyStatusEntry QFrame[tile="true"] QLabel { background: transparent; border: none; }
-- QDialog#LoyaltyStatusEntry QLabel[figureCaption="true"] { color: #6B7280; font-size: 11px; }
-- QDialog#LoyaltyStatusEntry QLabel[figureValue="true"] { color: #111827; font-size: 17px; font-weight: bold; }
-- QDialog#LoyaltyStatusEntry QLabel[figureCount="true"] { color: #6B7280; font-size: 11px; }
-- QDialog#LoyaltyStatusEntry QLabel#tileOutstandingValue,
-- QDialog#LoyaltyStatusEntry QLabel#tileExpValueValue { color: {{primary}}; }
-- QDialog#LoyaltyStatusEntry QLabel#tileEarnedValue { color: #15803D; }
-- QDialog#LoyaltyStatusEntry QLabel#tileRedeemedValue { color: #1D4ED8; }
-- QDialog#LoyaltyStatusEntry QLabel#tileEligibleValue { color: #0F766E; }
-- QDialog#LoyaltyStatusEntry QLabel#tileExpiringValue,
-- QDialog#LoyaltyStatusEntry QLabel#tileExp2Value { color: #B45309; }
-- QDialog#LoyaltyStatusEntry QLabel#tileExp1Value { color: #B91C1C; }
-- QDialog#LoyaltyStatusEntry QLabel[sectionHeading="true"] { color: {{primary}}; font-size: 11px; font-weight: bold; letter-spacing: 0.5px; }
-- QDialog#LoyaltyStatusEntry QFrame[card="true"] { background: #FFFFFF; border: 1px solid #E5E7EB; border-radius: 6px; }
-- QDialog#LoyaltyStatusEntry QFrame[card="true"] QLabel { background: transparent; border: none; }
-- QDialog#LoyaltyStatusEntry QLabel[cardTitle="true"] { color: {{primary}}; font-size: 11px; font-weight: bold; }
-- QDialog#LoyaltyStatusEntry QLabel[factValue="true"] { color: #111827; font-weight: 600; }
-- QDialog#LoyaltyStatusEntry QLabel#lblFactStatus[nexTone="good"] { color: #15803D; font-weight: bold; }
-- QDialog#LoyaltyStatusEntry QLabel#lblFactStatus[nexTone="warning"] { color: #B45309; font-weight: bold; }
-- QDialog#LoyaltyStatusEntry QLabel#lblGiftNow[nexTone="good"] { color: #0F766E; font-weight: 600; }
-- QDialog#LoyaltyStatusEntry QLabel#lblUnlotted[nexTone="warning"] { background: #FDF3E3; color: #B45309; padding: 4px 8px; border-radius: 4px; }
-- QDialog#LoyaltyStatusEntry QLabel#lblMonthlyTotals { font-weight: 600; color: #111827; }
-- QDialog#LoyaltyStatusEntry QSplitter::handle { background: transparent; }
-- QDialog#LoyaltyStatusEntry QFrame#frameButtons { background: #F8FAFC; border-top: 1px solid #E5E7EB; }
--
-- /* TillCashPositionEntry — Cash Position (S11, till notes 134): the tiles and
--    the flags band under the store grid (mockup
--    share/till/till_ho_cash_position_rev2_ui_mockup.png). */
-- QDialog#TillCashPositionEntry QFrame[nexRole="facts"] { background: #F9FAFB; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#TillCashPositionEntry QFrame[nexRole="facts"] QLabel { background: transparent; border: none; }
-- QDialog#TillCashPositionEntry QFrame[nexRole="facts"] QLabel[nexRole="cap"] { color: {{text.muted}}; font-size: 10px; font-weight: bold; }
-- QDialog#TillCashPositionEntry QFrame[nexRole="facts"] QLabel[nexRole="factValue"] { color: {{text}}; font-size: 15px; font-weight: bold; }
-- QDialog#TillCashPositionEntry QFrame[nexRole="facts"] QLabel[nexRole="factValue"][nexTone="danger"] { color: {{danger}}; }
-- QDialog#TillCashPositionEntry QFrame[nexRole="facts"] QLabel[nexRole="factValue"][nexTone="warning"] { color: #C2410C; }
-- QDialog#TillCashPositionEntry QFrame[nexRole="facts"] QLabel[nexRole="factValue"][nexTone="success"] { color: {{success}}; }
-- QDialog#TillCashPositionEntry QLabel[nexRole="refusals"] { background: #FEF2F2; border: 1px solid #FCA5A5; border-radius: 6px; padding: 6px 10px; color: {{text}}; }
-- QDialog#TillCashPositionEntry QLabel[nexRole="sectionCap"] { color: {{primary}}; font-weight: bold; font-size: 11px; }
--
-- /* GodownTransferEntry v36 (2026-10-26): godown_transfer_entry.ui — the Sept mockup + 3.0 Loading / Unloading */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#GodownTransferEntry | QWidget QDialog#GodownTransferEntry | QDialog#GodownTransferEntry QDialog */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#GodownTransferEntry QLabel[cap="true"] */
-- QDialog#GodownTransferEntry QFrame[card="true"] { background:#F8FAFC; border:1px solid #E2E8F0; border-radius:6px; }
-- QDialog#GodownTransferEntry QLabel[cardTitle="true"] { color:#7B1113; font-weight:bold; }
-- QDialog#GodownTransferEntry QLabel#lblFormTitle { font-size:20px; font-weight:bold; color:#111827; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#GodownTransferEntry QLabel#lblScope */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#GodownTransferEntry QLabel#lblAudit */
-- QDialog#GodownTransferEntry QLineEdit#txtVoucherNo * { background:#F3F4F6; color:#6B7280; }
-- /* v77 (TR-03): cut, no widget has these names at NexERP 1a9fe64: QDialog#GodownTransferEntry QLabel#lblShapeNote */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#GodownTransferEntry QLabel#lblLinesHint */
-- QDialog#GodownTransferEntry QLabel#lblCostNote { color:#7B1113; font-size:11px; }
-- QDialog#GodownTransferEntry QLabel#lblTotalValue { font-size:16px; font-weight:bold; color:#111827; }
-- QDialog#GodownTransferEntry QLabel#lblLines,
-- QDialog#GodownTransferEntry QLabel#lblTotalQty,
-- QDialog#GodownTransferEntry QLabel#lblCharges { font-weight:bold; color:#111827; }
-- /* v77 (TR-03): cut, no widget has these names at NexERP 1a9fe64: QDialog#GodownTransferEntry QLabel#lblTotalsNote */
-- QDialog#GodownTransferEntry QGroupBox { background:#FFFFFF; border:1px solid #E5E7EB; border-radius:6px; margin-top:14px; padding-top:8px; font-weight:600; color:#374151; }
-- QDialog#GodownTransferEntry QGroupBox::title { subcontrol-origin: margin; left:10px; padding:0 4px; color:#7B1113; }
-- QDialog#GodownTransferEntry QGroupBox QLabel { font-weight:normal; }
-- QDialog#GodownTransferEntry QLineEdit#txtLoadCharge,
-- QDialog#GodownTransferEntry QLineEdit#txtUnloadCharge { background:#F3F4F6; color:#111827; font-weight:bold; }
-- /* v77 (TR-03): cut, no widget has these names at NexERP 1a9fe64: QDialog#GodownTransferEntry QLabel#lblHandlingNote */
-- /* v77 (TR-03): cut, no widget has these names at NexERP 1a9fe64: QDialog#GodownTransferEntry QLabel#lblCancelNote */
-- QDialog#GodownTransferEntry QLabel#lblValidation { background:#FDECEC; color:#B42318; padding:8px 14px; border-radius:4px; font-weight:600; }
-- QDialog#GodownTransferEntry QLabel#lblHint { color:#8b1a1a; }
-- QDialog#GodownTransferEntry QFrame#frameButtons { background:#F8FAFC; border-top:1px solid #E5E7EB; }
-- QDialog#GodownTransferEntry QFrame#frameGodown[nexTone="missing"] NexDropdownSingle,
-- QDialog#GodownTransferEntry QFrame#frameToGodown[nexTone="missing"] NexDropdownSingle { border:1px solid #F87171; border-radius:4px; }
-- QDialog#GodownTransferEntry QLabel#lblStatus[nexTone="posted"] { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: #15803D; background: #E8F5EA; }
-- QDialog#GodownTransferEntry QLabel#lblStatus[nexTone="cancelled"] { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: #B42318; background: #FDE8E8; }
-- QDialog#GodownTransferEntry QLabel#lblStatus[nexTone="draft"] { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: #B45309; background: #FEF3E2; }
--
-- /* v37 (2026-10-26): Branch Outward (GodownTransferEntry in branch mode) — the IN TRANSIT pill + the transit panel */
-- QDialog#GodownTransferEntry QLabel#lblStatus[nexTone="transit"] { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: #1D4ED8; background: #E8EEFC; }
-- QDialog#GodownTransferEntry QFrame#frameToBranch[nexTone="missing"] NexDropdownSingle { border:1px solid #F87171; border-radius:4px; }
--
-- /* BranchInwardEntry v37 (2026-10-26): branch_inward_entry.ui — "Transfer In — receive" + 3.0 Unloading */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#BranchInwardEntry | QWidget QDialog#BranchInwardEntry | QDialog#BranchInwardEntry QDialog */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#BranchInwardEntry QLabel[cap="true"] */
-- QDialog#BranchInwardEntry QFrame[card="true"] { background:#F8FAFC; border:1px solid #E2E8F0; border-radius:6px; }
-- QDialog#BranchInwardEntry QLabel[cardTitle="true"] { color:#7B1113; font-weight:bold; }
-- QDialog#BranchInwardEntry QLabel#lblFormTitle { font-size:20px; font-weight:bold; color:#111827; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#BranchInwardEntry QLabel#lblScope */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#BranchInwardEntry QLabel#lblAudit */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#BranchInwardEntry QLabel#lblInboundHint | QDialog#BranchInwardEntry QLabel#lblLinesHint */
-- QDialog#BranchInwardEntry QLineEdit#txtVoucherNo, QDialog#BranchInwardEntry QLineEdit#txtAgainst,
-- QDialog#BranchInwardEntry QLineEdit#txtFromBranch, QDialog#BranchInwardEntry QLineEdit#txtToGodown { background:#F3F4F6; color:#374151; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#BranchInwardEntry QLabel#lblLinesNote */
-- QDialog#BranchInwardEntry QGroupBox { background:#FFFFFF; border:1px solid #E5E7EB; border-radius:6px; margin-top:14px; padding-top:8px; font-weight:600; color:#374151; }
-- QDialog#BranchInwardEntry QGroupBox::title { subcontrol-origin: margin; left:10px; padding:0 4px; color:#7B1113; }
-- QDialog#BranchInwardEntry QGroupBox QLabel { font-weight:normal; }
-- QDialog#BranchInwardEntry QLineEdit#txtUnloadCharge { background:#F3F4F6; color:#111827; font-weight:bold; }
-- /* v77 (TR-03): cut, no widget has these names at NexERP 1a9fe64: QDialog#BranchInwardEntry QLabel#lblHandlingNote */
-- QDialog#BranchInwardEntry QFrame#frameOutcome[nexTone="warn"] { background:#FEF3E2; border:1px solid #F5D9A8; border-radius:6px; }
-- QDialog#BranchInwardEntry QFrame#frameOutcome[nexTone="warn"] QLabel#lblOutcomeTitle { color:#B45309; font-weight:bold; }
-- QDialog#BranchInwardEntry QFrame#frameOutcome[nexTone="good"] { background:#E8F5EA; border:1px solid #B7E0C0; border-radius:6px; }
-- QDialog#BranchInwardEntry QFrame#frameOutcome[nexTone="good"] QLabel#lblOutcomeTitle { color:#15803D; font-weight:bold; }
-- QDialog#BranchInwardEntry QFrame#frameOutcome QLabel#lblOutcome { color:#374151; }
-- /* v77 (TR-03): cut, no widget has these names at NexERP 1a9fe64: QDialog#BranchInwardEntry QLabel#lblCancelNote */
-- QDialog#BranchInwardEntry QLabel#lblValidation { background:#FDECEC; color:#B42318; padding:8px 14px; border-radius:4px; font-weight:600; }
-- QDialog#BranchInwardEntry QLabel#lblHint { color:#8b1a1a; }
-- QDialog#BranchInwardEntry QFrame#frameButtons { background:#F8FAFC; border-top:1px solid #E5E7EB; }
-- QDialog#BranchInwardEntry QLabel#lblStatus[nexTone="posted"] { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: #15803D; background: #E8F5EA; }
-- QDialog#BranchInwardEntry QLabel#lblStatus[nexTone="draft"] { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: #B45309; background: #FEF3E2; }
-- /* v38 (2026-10-26): Branch Inward outcome title carries its own tone (a child is not repolished with its frame) */
-- QDialog#BranchInwardEntry QLabel#lblOutcomeTitle[nexTone="warn"] { color:#B45309; font-weight:bold; }
-- QDialog#BranchInwardEntry QLabel#lblOutcomeTitle[nexTone="good"] { color:#15803D; font-weight:bold; }
--
-- /* v39 (2026-10-26): the grid popup says what is being picked (NexPopupWindow title / hint / records) */
-- NexPopupWindow { border: 1px solid {{primary}}; background: {{surface}}; }
-- NexPopupWindow QLabel#popupTitle { color: {{primary}}; font-weight: bold; font-size: 14px; padding: 4px 2px; }
-- NexPopupWindow QLabel#popupHint { color: #9CA3AF; font-size: 11px; }
-- NexPopupWindow QLabel#popupRecords { color: {{text.muted}}; font-size: 11px; font-weight: normal; }
-- NexPopupWindow QLineEdit#popupSearch { border: 1px solid {{border}}; border-radius: 4px; padding: 4px 6px; }
-- NexPopupWindow QLineEdit#popupSearch:focus { border: 1px solid {{primary}}; }
--
-- /* v39: Item list extra actions styled like Add / Edit / Delete — Scheduled amber, Qty price teal, Change rate indigo */
-- QToolButton[nexRole="masterActionButton"][nexAction="scheduled"] { background-color: #FFFBEB; color: #B45309; border: 1px solid #FDE68A; }
-- QToolButton[nexRole="masterActionButton"][nexAction="scheduled"]:hover { background-color: #FEF3C7; border: 1px solid #FCD34D; color: #92400E; }
-- QToolButton[nexRole="masterActionButton"][nexAction="scheduled"]:pressed { background-color: #FDE68A; border: 1px solid #F59E0B; color: #78350F; }
-- QToolButton[nexRole="masterActionButton"][nexAction="qtyPrice"] { background-color: #F0FDFA; color: #0F766E; border: 1px solid #99F6E4; }
-- QToolButton[nexRole="masterActionButton"][nexAction="qtyPrice"]:hover { background-color: #CCFBF1; border: 1px solid #5EEAD4; color: #115E59; }
-- QToolButton[nexRole="masterActionButton"][nexAction="qtyPrice"]:pressed { background-color: #99F6E4; border: 1px solid #2DD4BF; color: #134E4A; }
-- QToolButton[nexRole="masterActionButton"][nexAction="changeRate"] { background-color: #EEF2FF; color: #4338CA; border: 1px solid #C7D2FE; }
-- QToolButton[nexRole="masterActionButton"][nexAction="changeRate"]:hover { background-color: #E0E7FF; border: 1px solid #A5B4FC; color: #3730A3; }
-- QToolButton[nexRole="masterActionButton"][nexAction="changeRate"]:pressed { background-color: #C7D2FE; border: 1px solid #818CF8; color: #312E81; }
--
-- /* v39: Price Change Log — the filters popup (F4) and the summary line under the bar */
-- QDialog#priceLogFilterDialog { background-color: #FFFFFF; }
-- QDialog#priceLogFilterDialog QLabel#lblFilterTitle { color: {{primary}}; font-weight: bold; font-size: 14px; }
-- QDialog#PriceChangeLog QLabel#lblFilterSummary { color: {{text.muted}}; font-size: 11px; }
-- QDialog#PriceChangeLog QPushButton#btnFilters[nexTone="active"] { background: {{primary.soft}}; border: 1px solid {{primary.soft.border}}; color: {{primary}}; font-weight: bold; }
--
-- /* v40 (2026-10-26): Ageing Slabs — the ladder editor (menu 294) */
-- /* v78 (B1): folded into its role (roles-kit/build_batch.py): QDialog#AgeingSlabEntry */
-- /* v78 (B1): folded into its role (roles-kit/build_batch.py): QDialog#AgeingSlabEntry QLabel#lblFormTitle */
-- /* v78 (B1): folded into its role (roles-kit/build_batch.py): QDialog#AgeingSlabEntry QLabel#lblScope */
-- /* v78 (B1): folded into its role (roles-kit/build_batch.py): QDialog#AgeingSlabEntry QLabel[cardTitle="true"] */
-- QDialog#AgeingSlabEntry QLabel#lblInfo { background: #E8EEFC; color: #1D4ED8; padding: 8px 14px; border-radius: 4px; }
-- QDialog#AgeingSlabEntry QLabel#lblStatus[nexTone="default"] { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: #1D4ED8; background: #E8EEFC; }
-- QDialog#AgeingSlabEntry QLabel#lblStatus[nexTone="own"] { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: {{primary}}; background: {{primary.soft}}; }
-- QDialog#AgeingSlabEntry QLabel#lblCheck[nexTone="good"] { background: #E8F5EA; color: #15803D; padding: 8px 14px; border-radius: 4px; font-weight: 600; }
-- QDialog#AgeingSlabEntry QLabel#lblCheck[nexTone="bad"] { background: #FDECEC; color: #B42318; padding: 8px 14px; border-radius: 4px; font-weight: 600; }
-- QDialog#AgeingSlabEntry QFrame#frameButtons { background: #F8FAFC; border-top: 1px solid #E5E7EB; }
-- /* v78 (B1): folded into its role (roles-kit/build_batch.py): QDialog#AgeingSlabEntry QLabel#lblFootNote */
--
-- /* v41 (2026-10-28): Purchase Entry (menu 24) — B9 supplier chips under the header, the item strip under the lines */
-- QDialog#PurchaseInvoiceEntry QWidget#supplierChips QLabel[nexRole="pill"] { background: {{surface}}; border: 1px solid {{border}}; color: {{text}}; font-size: 11px; font-weight: bold; padding: 2px 10px; border-radius: 10px; }
-- QDialog#PurchaseInvoiceEntry QWidget#supplierChips QLabel[nexRole="pill"][nexTone] { border: none; padding: 3px 10px; }
-- QDialog#PurchaseInvoiceEntry QWidget#supplierChips QLabel[nexRole="pill"][nexTone="neutral"] { border: 1px solid {{border}}; padding: 2px 10px; }
-- QDialog#PurchaseInvoiceEntry QWidget#supplierChips QLabel[nexRole="pill"][nexTone="warning"] { background: {{warning.bg}}; color: {{warning}}; }
-- QDialog#PurchaseInvoiceEntry QWidget#supplierChips QLabel[nexRole="pill"][nexTone="info"] { background: {{info.bg}}; color: {{info}}; }
-- QDialog#PurchaseInvoiceEntry QWidget#supplierChips QLabel[nexRole="pill"][nexTone="success"] { background: {{success.bg}}; color: {{success}}; }
-- QDialog#PurchaseInvoiceEntry QWidget#supplierChips QLabel[nexRole="pill"][nexTone="danger"] { background: {{danger.bg}}; color: {{danger}}; }
-- QDialog#PurchaseInvoiceEntry QLabel#lblItemContext { background: {{surface.alt}}; color: {{text}}; font-size: 12px; padding: 6px 12px; border-radius: 4px; }
-- QDialog#PurchaseInvoiceEntry QLabel#lblItemContext[nexTone="empty"] { color: {{text.muted}}; }
-- /* ── Purchase Invoice (menu 24) — the approved mockup frame (share/purchase/purchase_invoice_ui_mockup.png), v42 ── */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseInvoiceEntry | QWidget QDialog#PurchaseInvoiceEntry | QDialog#PurchaseInvoiceEntry QDialog */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseInvoiceEntry QScrollArea#scrollBody | QDialog#PurchaseInvoiceEntry QWidget#invoiceBody */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseInvoiceEntry QLabel#lblFormTitle */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseInvoiceEntry QLabel#lblSubtitle */
-- QDialog#PurchaseInvoiceEntry QLabel#lblStatus { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: {{warning}}; background: {{warning.bg}}; }
-- QDialog#PurchaseInvoiceEntry QLabel#lblStatus[nexTone="posted"] { color: {{success}}; background: {{success.bg}}; }
-- QDialog#PurchaseInvoiceEntry QLabel#lblStatus[nexTone="cancelled"] { color: {{danger}}; background: {{danger.bg}}; }
-- QDialog#PurchaseInvoiceEntry QLabel#lblStatus[nexTone="hold"] { color: {{danger}}; background: {{warning.bg}}; }
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseInvoiceEntry QLabel[nexRole="sectionTitle"] */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseInvoiceEntry QLabel[nexRole="sectionHint"] */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseInvoiceEntry QFrame#sectionRule */
-- QDialog#PurchaseInvoiceEntry QLabel[cap="true"] { color: {{text.muted}}; }
-- QDialog#PurchaseInvoiceEntry QLineEdit:read-only { background: {{surface.alt}}; color: {{text.muted}}; }
-- QDialog#PurchaseInvoiceEntry QLineEdit#txtTransport:read-only { background: {{surface}}; color: {{text}}; }
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseInvoiceEntry QLabel#lblDue */
-- QDialog#PurchaseInvoiceEntry QLabel#lblPriceKept { color: {{warning}}; font-size: 12px; }
-- QDialog#PurchaseInvoiceEntry QLabel#lblHint { color: {{text.muted}}; }
-- /* More columns */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseInvoiceEntry QLabel[nexRole="moreCaption"] */
-- QDialog#PurchaseInvoiceEntry QPushButton[nexRole="moreChip"] { background: {{surface.alt}}; color: {{text}}; border: 1px solid {{border}}; border-radius: 10px; padding: 2px 10px; font-size: 10px; font-weight: bold; min-height: 16px; }
-- QDialog#PurchaseInvoiceEntry QPushButton[nexRole="moreChip"]:checked { background: {{primary.soft}}; color: {{primary}}; border: 1px solid {{primary.soft.border}}; }
-- QDialog#PurchaseInvoiceEntry QPushButton[nexRole="moreChip"]:disabled { color: {{text.muted}}; border: 1px dashed {{border}}; }
-- /* F12 panels */
-- QDialog#PurchaseInvoiceEntry QDialog#PurchaseAllocDialog { background: {{surface}}; }
-- /* TOTALS */
-- /* v77 (TR-03): cut, no widget has these names at NexERP 1a9fe64: QDialog#PurchaseInvoiceEntry QFrame#totalsBox */
-- /* v77 (TR-03): cut, no widget has these names at NexERP 1a9fe64: QDialog#PurchaseInvoiceEntry QFrame#totalsBox QLabel[nexRole="totalCap"] */
-- /* v77 (TR-03): cut, no widget has these names at NexERP 1a9fe64: QDialog#PurchaseInvoiceEntry QFrame#totalsBox QLabel[nexRole="totalCapStrong"] */
-- /* v77 (TR-03): cut, no widget has these names at NexERP 1a9fe64: QDialog#PurchaseInvoiceEntry QFrame#totalsBox QLabel[nexRole="totalValue"] */
-- /* v77 (TR-03): cut, no widget has these names at NexERP 1a9fe64: QDialog#PurchaseInvoiceEntry QFrame#totalsBox QLabel[nexRole="totalValueStrong"] */
-- /* v77 (TR-03): cut, no widget has these names at NexERP 1a9fe64: QDialog#PurchaseInvoiceEntry QFrame#totalsBox QLabel[nexTone="muted"] */
-- /* v77 (TR-03): cut, no widget has these names at NexERP 1a9fe64: QDialog#PurchaseInvoiceEntry QFrame#totalsBox QLabel[nexTone="good"] */
-- /* v77 (TR-03): cut, no widget has these names at NexERP 1a9fe64: QDialog#PurchaseInvoiceEntry QFrame#totalsBox QLabel[nexTone="bad"] */
-- /* v77 (TR-03): cut, no widget has these names at NexERP 1a9fe64: QDialog#PurchaseInvoiceEntry QFrame#totalsBox QLabel[nexTone="warn"] */
-- /* v77 (TR-03): cut, no widget has these names at NexERP 1a9fe64: QDialog#PurchaseInvoiceEntry QFrame#totalsBox QFrame#totalsRule */
-- /* v77 (TR-03): cut, no widget has these names at NexERP 1a9fe64: QDialog#PurchaseInvoiceEntry QFrame#totalsBox QLineEdit[nexRole="totalEdit"] */
-- /* WARN / REFUSE strip */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseInvoiceEntry QFrame#warnStrip */
-- QDialog#PurchaseInvoiceEntry QFrame#warnStrip QLabel[nexRole="issuePill"] { font-size: 10px; font-weight: bold; border-radius: 8px; padding: 2px 6px; color: {{on.primary}}; background: {{warning}}; }
-- QDialog#PurchaseInvoiceEntry QFrame#warnStrip QLabel[nexRole="issuePill"][nexTone="refuse"] { background: {{danger}}; }
-- QDialog#PurchaseInvoiceEntry QFrame#warnStrip QLabel[nexRole="issueCode"] { font-family: monospace; font-weight: bold; font-size: 11px; color: {{warning}}; }
-- QDialog#PurchaseInvoiceEntry QFrame#warnStrip QLabel[nexRole="issueCode"][nexTone="refuse"] { color: {{danger}}; }
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseInvoiceEntry QFrame#warnStrip QLabel[nexRole="issueText"] */
-- QDialog#PurchaseInvoiceEntry QFrame#warnStrip QCheckBox#chkOverride { color: {{text.muted}}; }
-- /* the foot under the page */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseInvoiceEntry QWidget#frameButtons */
-- /* ── Purchase Order (menu 23) — the approved mockup frame (share/purchase/purchase_order_ui_mockup.png), v43 ── */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseOrderEntry | QWidget QDialog#PurchaseOrderEntry */
-- /* v73: cut, reaches no widget at NexERP a7db951: QDialog#PurchaseOrderEntry QScrollArea#scrollBody | QDialog#PurchaseOrderEntry QWidget#orderBody */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseOrderEntry QLabel#lblFormTitle */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseOrderEntry QLabel#lblSubtitle */
-- /* the status pill: draft / confirmed / part_received / received / closed / awaiting_approval / not_approved / cancelled / amending */
-- QDialog#PurchaseOrderEntry QLabel#lblStatus { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: {{warning}}; background: {{warning.bg}}; }
-- QDialog#PurchaseOrderEntry QLabel#lblStatus[nexTone="confirmed"] { color: {{primary}}; background: {{primary.soft}}; }
-- QDialog#PurchaseOrderEntry QLabel#lblStatus[nexTone="part_received"] { color: {{info}}; background: {{info.bg}}; }
-- QDialog#PurchaseOrderEntry QLabel#lblStatus[nexTone="received"] { color: {{success}}; background: {{success.bg}}; }
-- QDialog#PurchaseOrderEntry QLabel#lblStatus[nexTone="closed"] { color: {{text.muted}}; background: {{surface.alt}}; }
-- QDialog#PurchaseOrderEntry QLabel#lblStatus[nexTone="cancelled"],
-- QDialog#PurchaseOrderEntry QLabel#lblStatus[nexTone="not_approved"] { color: {{danger}}; background: {{danger.bg}}; }
-- /* section headings: THE HEADER / THE LINES / ESTIMATED CHARGES */
-- /* v73: cut, reaches no widget at NexERP a7db951: QDialog#PurchaseOrderEntry QLabel[nexRole="sectionTitle"] */
-- /* v73: cut, reaches no widget at NexERP a7db951: QDialog#PurchaseOrderEntry QLabel[nexRole="sectionHint"] */
-- /* v73: cut, reaches no widget at NexERP a7db951: QDialog#PurchaseOrderEntry QFrame#sectionRule */
-- QDialog#PurchaseOrderEntry QLabel[cap="true"] { color: {{text.muted}}; }
-- QDialog#PurchaseOrderEntry QLineEdit:read-only { background: {{surface.alt}}; color: {{text.muted}}; }
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseOrderEntry QLabel#lblCreditNote */
-- QDialog#PurchaseOrderEntry QLabel#lblHint { color: {{text.muted}}; }
-- /* the totals strip: Lines · Ordered value · Received · Pending · Short-closed · PO total */
-- /* v73: cut, reaches no widget at NexERP a7db951: QDialog#PurchaseOrderEntry QFrame#totalsStrip */
-- /* v73: cut, reaches no widget at NexERP a7db951: QDialog#PurchaseOrderEntry QFrame#totalsStrip QLabel[nexRole="stripCap"] */
-- /* v73: cut, reaches no widget at NexERP a7db951: QDialog#PurchaseOrderEntry QFrame#totalsStrip QLabel[nexRole="stripValue"] */
-- /* v73: cut, reaches no widget at NexERP a7db951: QDialog#PurchaseOrderEntry QFrame#totalsStrip QLabel[nexRole="stripValueStrong"] */
-- /* v73: cut, reaches no widget at NexERP a7db951: QDialog#PurchaseOrderEntry QFrame#totalsStrip QLabel[nexTone="good"] */
-- /* v73: cut, reaches no widget at NexERP a7db951: QDialog#PurchaseOrderEntry QFrame#totalsStrip QLabel[nexTone="warn"] */
-- /* v73: cut, reaches no widget at NexERP a7db951: QDialog#PurchaseOrderEntry QFrame#totalsStrip QLabel[nexTone="bad"] */
-- /* v73: cut, reaches no widget at NexERP a7db951: QDialog#PurchaseOrderEntry QFrame#totalsStrip QLabel[nexTone="muted"] */
-- /* the foot under the page */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseOrderEntry QWidget#frameButtons */
-- /* ── GRN (menu 196) — the approved mockup frame (share/purchase/purchase_grn_ui_mockup.png), v44 ── */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#GrnEntry | QWidget QDialog#GrnEntry | QDialog#GrnEntry QDialog */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#GrnEntry QScrollArea#scrollBody | QDialog#GrnEntry QWidget#grnBody */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#GrnEntry QLabel#lblFormTitle */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#GrnEntry QLabel#lblSubtitle */
-- /* the status pill: draft / posted / billed / part / cancelled */
-- QDialog#GrnEntry QLabel#lblStatus { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: {{warning}}; background: {{warning.bg}}; }
-- QDialog#GrnEntry QLabel#lblStatus[nexTone="posted"] { color: {{primary}}; background: {{primary.soft}}; }
-- QDialog#GrnEntry QLabel#lblStatus[nexTone="part"] { color: {{info}}; background: {{info.bg}}; }
-- QDialog#GrnEntry QLabel#lblStatus[nexTone="billed"] { color: {{success}}; background: {{success.bg}}; }
-- QDialog#GrnEntry QLabel#lblStatus[nexTone="cancelled"] { color: {{danger}}; background: {{danger.bg}}; }
-- /* section headings: THE HEADER / WHAT ARRIVED / F12 — BATCH SPLIT / CHARGES */
-- QDialog#GrnEntry QLabel[nexRole="sectionTitle"] { color: {{primary}}; font-weight: bold; font-size: 12px; }
-- QDialog#GrnEntry QLabel[nexRole="sectionHint"] { color: {{text.muted}}; font-family: monospace; font-size: 10px; }
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#GrnEntry QFrame#sectionRule */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#GrnEntry QLabel[cap="true"] */
-- QDialog#GrnEntry QLineEdit:read-only { background: {{surface.alt}}; color: {{text.muted}}; }
-- QDialog#GrnEntry QLineEdit#txtTransport:read-only { background: {{surface}}; color: {{text}}; }
-- QDialog#GrnEntry QLabel#lblHint { color: {{text.muted}}; }
-- /* v73: cut, reaches no widget at NexERP a7db951: QDialog#GrnEntry QLabel#lblAllocPlaceholder */
-- /* F12 inline under the lines (the shared alloc panel) */
-- QDialog#GrnEntry QDialog#PurchaseAllocDialog { background: {{surface}}; }
-- /* the totals strip: Lines · Received (base) · Damaged · Short (vs challan) · Off-bill charges · Provisional value */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#GrnEntry QFrame#totalsStrip */
-- QDialog#GrnEntry QFrame#totalsStrip QLabel[nexRole="stripCap"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#GrnEntry QFrame#totalsStrip QLabel[nexRole="stripValue"] { color: {{text}}; }
-- QDialog#GrnEntry QFrame#totalsStrip QLabel[nexRole="stripValueStrong"] { color: {{text}}; font-weight: bold; font-size: 15px; }
-- /* v73: cut, reaches no widget at NexERP a7db951: QDialog#GrnEntry QFrame#totalsStrip QLabel[nexTone="good"] */
-- QDialog#GrnEntry QFrame#totalsStrip QLabel[nexTone="warn"] { color: {{warning}}; }
-- QDialog#GrnEntry QFrame#totalsStrip QLabel[nexTone="bad"] { color: {{danger}}; }
-- QDialog#GrnEntry QFrame#totalsStrip QLabel[nexTone="muted"] { color: {{text.muted}}; }
-- /* the WARN / REFUSE strip over the buttons, with "override (logged)" */
-- /* v73: cut, reaches no widget at NexERP a7db951: QDialog#GrnEntry QFrame#warnStrip */
-- /* v73: cut, reaches no widget at NexERP a7db951: QDialog#GrnEntry QFrame#warnStrip QLabel[nexRole="issuePill"] */
-- /* v73: cut, reaches no widget at NexERP a7db951: QDialog#GrnEntry QFrame#warnStrip QLabel[nexRole="issuePill"][nexTone="refuse"] */
-- /* v73: cut, reaches no widget at NexERP a7db951: QDialog#GrnEntry QFrame#warnStrip QLabel[nexRole="issueCode"] */
-- /* v73: cut, reaches no widget at NexERP a7db951: QDialog#GrnEntry QFrame#warnStrip QLabel[nexRole="issueCode"][nexTone="refuse"] */
-- /* v73: cut, reaches no widget at NexERP a7db951: QDialog#GrnEntry QFrame#warnStrip QLabel[nexRole="issueText"] */
-- /* v73: cut, reaches no widget at NexERP a7db951: QDialog#GrnEntry QFrame#warnStrip QCheckBox#chkOverride */
-- /* the foot under the page */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#GrnEntry QWidget#frameButtons */
-- /* ── Purchase Return (menu 25) — the approved mockup frame (share/purchase/purchase_return_ui_mockup.png), v45 ── */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseReturnEntry | QWidget QDialog#PurchaseReturnEntry | QDialog#PurchaseReturnEntry QDialog */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseReturnEntry QScrollArea#scrollBody */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseReturnEntry QLabel#lblFormTitle */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseReturnEntry QLabel#lblSubtitle */
-- /* the status pill: draft / posted / cancelled */
-- QDialog#PurchaseReturnEntry QLabel#lblStatus { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: {{warning}}; background: {{warning.bg}}; }
-- QDialog#PurchaseReturnEntry QLabel#lblStatus[nexTone="posted"] { color: {{primary}}; background: {{primary.soft}}; }
-- QDialog#PurchaseReturnEntry QLabel#lblStatus[nexTone="cancelled"] { color: {{danger}}; background: {{danger.bg}}; }
-- /* section headings: THE HEADER / THE ROWS / THE FOUR OUTCOMES */
-- QDialog#PurchaseReturnEntry QLabel[nexRole="sectionTitle"] { color: {{primary}}; font-weight: bold; font-size: 12px; }
-- QDialog#PurchaseReturnEntry QLabel[nexRole="sectionHint"] { color: {{text.muted}}; font-family: monospace; font-size: 10px; }
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseReturnEntry QFrame#sectionRule */
-- QDialog#PurchaseReturnEntry QLabel[cap="true"] { color: {{text.muted}}; }
-- QDialog#PurchaseReturnEntry QLineEdit:read-only { background: {{surface.alt}}; color: {{text.muted}}; }
-- QDialog#PurchaseReturnEntry QLineEdit#txtTransport:read-only { background: {{surface}}; color: {{text}}; }
-- QDialog#PurchaseReturnEntry QLabel#lblHint { color: {{text.muted}}; }
-- /* the totals strip: Rows · Return now (debit note) · Claims raised · Replace qty due · ITC reversed · Supplier balance now */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseReturnEntry QFrame#totalsStrip */
-- QDialog#PurchaseReturnEntry QFrame#totalsStrip QLabel[nexRole="stripCap"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#PurchaseReturnEntry QFrame#totalsStrip QLabel[nexRole="stripValue"] { color: {{text}}; }
-- QDialog#PurchaseReturnEntry QFrame#totalsStrip QLabel[nexRole="stripValueStrong"] { color: {{text}}; font-weight: bold; font-size: 15px; }
-- QDialog#PurchaseReturnEntry QFrame#totalsStrip QLabel[nexTone="good"] { color: {{success}}; }
-- QDialog#PurchaseReturnEntry QFrame#totalsStrip QLabel[nexTone="warn"] { color: {{warning}}; }
-- QDialog#PurchaseReturnEntry QFrame#totalsStrip QLabel[nexTone="bad"] { color: {{danger}}; }
-- QDialog#PurchaseReturnEntry QFrame#totalsStrip QLabel[nexTone="muted"] { color: {{text.muted}}; }
-- QDialog#PurchaseReturnEntry QFrame#totalsStrip QLabel[nexTone="info"] { color: {{info}}; }
-- /* THE FOUR OUTCOMES — the fixed legend (Outcome · Goods · Money · ITC · Closes when) */
-- QDialog#PurchaseReturnEntry QFrame#outcomeLegend { border: 1px solid {{border}}; background: {{border}}; }
-- QDialog#PurchaseReturnEntry QFrame#outcomeLegend QLabel { padding: 5px 8px; background: {{surface}}; color: {{text}}; }
-- QDialog#PurchaseReturnEntry QFrame#outcomeLegend QLabel[nexRole="legendHead"] { background: {{surface.alt}}; color: {{text}}; font-weight: bold; }
-- QDialog#PurchaseReturnEntry QFrame#outcomeLegend QLabel[nexRole="legendName"] { font-weight: bold; }
-- /* the WARN / REFUSE strip over the buttons, (no override on a return) */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseReturnEntry QFrame#warnStrip */
-- QDialog#PurchaseReturnEntry QFrame#warnStrip QLabel[nexRole="issuePill"] { font-size: 10px; font-weight: bold; border-radius: 8px; padding: 2px 6px; color: {{on.primary}}; background: {{warning}}; }
-- QDialog#PurchaseReturnEntry QFrame#warnStrip QLabel[nexRole="issuePill"][nexTone="refuse"] { background: {{danger}}; }
-- QDialog#PurchaseReturnEntry QFrame#warnStrip QLabel[nexRole="issueCode"] { font-family: monospace; font-weight: bold; font-size: 11px; color: {{warning}}; }
-- QDialog#PurchaseReturnEntry QFrame#warnStrip QLabel[nexRole="issueCode"][nexTone="refuse"] { color: {{danger}}; }
-- QDialog#PurchaseReturnEntry QFrame#warnStrip QLabel[nexRole="issueText"] { color: {{text}}; }
-- QDialog#PurchaseReturnEntry QFrame#warnStrip QCheckBox#chkOverride { color: {{text.muted}}; }
-- /* the foot under the page */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseReturnEntry QWidget#frameButtons */
-- /* ── Supplier Dues (menu 297) — the approved mockup (share/purchase/purchase_claims_shortage_ui_mockup.png, "Supplier dues"), v46 ── */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#SupplierDuesPage | QWidget QDialog#SupplierDuesPage | QDialog#SupplierDuesPage QDialog */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#SupplierDuesPage QScrollArea#scrollBody | QDialog#SupplierDuesPage QWidget#duesBody */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#SupplierDuesPage QLabel#lblFormTitle */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#SupplierDuesPage QLabel#lblSubtitle */
-- /* the "3 OPEN" chip (amber) / NOTHING OPEN */
-- QDialog#SupplierDuesPage QLabel#lblStatus { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: {{warning}}; background: {{warning.bg}}; }
-- QDialog#SupplierDuesPage QLabel#lblStatus[nexTone="clear"] { color: {{success}}; background: {{success.bg}}; }
-- /* section headings: A. CLAIMS — money expected / B. SHORTAGES & REPLACEMENTS — goods expected */
-- QDialog#SupplierDuesPage QLabel[nexRole="sectionTitle"] { color: {{primary}}; font-weight: bold; font-size: 12px; }
-- QDialog#SupplierDuesPage QLabel[nexRole="sectionHint"] { color: {{text.muted}}; font-family: monospace; font-size: 10px; }
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#SupplierDuesPage QFrame#sectionRule */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#SupplierDuesPage QLabel[cap="true"] */
-- QDialog#SupplierDuesPage QLabel#lblHint { color: {{text.muted}}; }
-- /* the Settle claim box (grey inset) and the What Settle writes box (white) */
-- QDialog#SupplierDuesPage QFrame#settlePanel { background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 8px; }
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#SupplierDuesPage QFrame#previewPanel */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#SupplierDuesPage QFrame#settlePanel QLabel#lblSettleTitle | QDialog#SupplierDuesPage QFrame#previewPanel QLabel#lblPreviewTitle */
-- QDialog#SupplierDuesPage QFrame#settlePanel QLineEdit#txtAmount:enabled { border: 1px solid {{primary}}; }
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#SupplierDuesPage QFrame#settlePanel QLabel#lblSettleNote */
-- /* the voucher legs, mono as the mockup: Dr … · Cr … · amount */
-- QDialog#SupplierDuesPage QFrame#previewPanel QLabel[nexRole="previewDr"],
-- QDialog#SupplierDuesPage QFrame#previewPanel QLabel[nexRole="previewCr"] { font-family: monospace; font-size: 11px; color: {{text}}; }
-- QDialog#SupplierDuesPage QFrame#previewPanel QLabel[nexRole="previewAmount"] { font-family: monospace; font-size: 11px; font-weight: bold; color: {{text}}; }
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#SupplierDuesPage QFrame#previewPanel QLabel#lblPreviewMsg */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#SupplierDuesPage QFrame#previewPanel QLabel#lblPreviewMsg[nexTone="danger"] */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#SupplierDuesPage QFrame#previewPanel QLabel#lblPreviewTotals */
-- QDialog#SupplierDuesPage QFrame#previewPanel QLabel[nexRole="previewNote"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#SupplierDuesPage QFrame#previewPanel QLabel#lblCashNote { color: {{info}}; font-size: 11px; }
-- QDialog#SupplierDuesPage QFrame#previewPanel QLabel#lnkReceipt { color: {{primary}}; font-size: 11px; }
-- /* the totals strip: Claims · Money open · Credited · written off · Shortages · Goods value open · GST held */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#SupplierDuesPage QFrame#totalsStrip */
-- QDialog#SupplierDuesPage QFrame#totalsStrip QLabel[nexRole="stripCap"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#SupplierDuesPage QFrame#totalsStrip QLabel[nexRole="stripValue"] { color: {{text}}; }
-- QDialog#SupplierDuesPage QFrame#totalsStrip QLabel[nexRole="stripValueStrong"] { color: {{text}}; font-weight: bold; font-size: 15px; }
-- QDialog#SupplierDuesPage QFrame#totalsStrip QLabel[nexTone="good"] { color: {{success}}; }
-- QDialog#SupplierDuesPage QFrame#totalsStrip QLabel[nexTone="warn"] { color: {{warning}}; }
-- QDialog#SupplierDuesPage QFrame#totalsStrip QLabel[nexTone="bad"] { color: {{danger}}; }
-- QDialog#SupplierDuesPage QFrame#totalsStrip QLabel[nexTone="muted"] { color: {{text.muted}}; }
-- QDialog#SupplierDuesPage QFrame#totalsStrip QLabel[nexTone="info"] { color: {{info}}; }
-- /* the foot under the page */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#SupplierDuesPage QWidget#frameButtons */
-- /* Close row… popup (QDialog#ShortageCloseDialog) */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#ShortageCloseDialog */
-- QDialog#ShortageCloseDialog QLabel#lblDialogTitle { color: {{text}}; font-weight: bold; font-size: 13px; }
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#ShortageCloseDialog QLabel[cap="true"] */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#ShortageCloseDialog QLabel#lblHint */
-- /* ── Shortage Receipt (menu 195) — the approved mockup (share/purchase/purchase_claims_shortage_ui_mockup.png, "SHORTAGES & REPLACEMENTS"), v47 ── */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#ShortageReceiptEntry | QWidget QDialog#ShortageReceiptEntry | QDialog#ShortageReceiptEntry QDialog */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#ShortageReceiptEntry QScrollArea#scrollBody | QDialog#ShortageReceiptEntry QWidget#shortageBody */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#ShortageReceiptEntry QLabel#lblFormTitle */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#ShortageReceiptEntry QLabel#lblSubtitle */
-- /* the pill: "3 OPEN" (amber) on a new receipt / NOTHING OPEN; draft / posted / cancelled once saved */
-- QDialog#ShortageReceiptEntry QLabel#lblStatus { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: {{warning}}; background: {{warning.bg}}; }
-- QDialog#ShortageReceiptEntry QLabel#lblStatus[nexTone="clear"] { color: {{success}}; background: {{success.bg}}; }
-- QDialog#ShortageReceiptEntry QLabel#lblStatus[nexTone="posted"] { color: {{primary}}; background: {{primary.soft}}; }
-- QDialog#ShortageReceiptEntry QLabel#lblStatus[nexTone="cancelled"] { color: {{danger}}; background: {{danger.bg}}; }
-- /* the section heading: SHORTAGES & REPLACEMENTS — goods expected (+ the grey mono hint) */
-- QDialog#ShortageReceiptEntry QLabel[nexRole="sectionTitle"] { color: {{primary}}; font-weight: bold; font-size: 12px; }
-- QDialog#ShortageReceiptEntry QLabel[nexRole="sectionHint"] { color: {{text.muted}}; font-family: monospace; font-size: 10px; }
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#ShortageReceiptEntry QFrame#sectionRule */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#ShortageReceiptEntry QLabel[cap="true"] */
-- /* Receipt No: the grey given-on-save box */
-- QDialog#ShortageReceiptEntry QLineEdit:read-only { background: {{surface.alt}}; color: {{text.muted}}; }
-- QDialog#ShortageReceiptEntry QLabel#lblHint { color: {{text.muted}}; }
-- /* F12 inline under the lines (the shared alloc panel) */
-- QDialog#ShortageReceiptEntry QDialog#PurchaseAllocDialog { background: {{surface}}; }
-- /* the strip: Ticked rows · Receive now (base) · Stock in at original cost · ITC released (green) · Still open after this (amber) */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#ShortageReceiptEntry QFrame#totalsStrip */
-- QDialog#ShortageReceiptEntry QFrame#totalsStrip QLabel[nexRole="stripCap"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#ShortageReceiptEntry QFrame#totalsStrip QLabel[nexRole="stripValue"] { color: {{text}}; }
-- QDialog#ShortageReceiptEntry QFrame#totalsStrip QLabel[nexRole="stripValueStrong"] { color: {{text}}; font-weight: bold; font-size: 15px; }
-- QDialog#ShortageReceiptEntry QFrame#totalsStrip QLabel[nexTone="good"] { color: {{success}}; }
-- QDialog#ShortageReceiptEntry QFrame#totalsStrip QLabel[nexTone="warn"] { color: {{warning}}; }
-- QDialog#ShortageReceiptEntry QFrame#totalsStrip QLabel[nexTone="bad"] { color: {{danger}}; }
-- QDialog#ShortageReceiptEntry QFrame#totalsStrip QLabel[nexTone="muted"] { color: {{text.muted}}; }
-- /* the foot under the page */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#ShortageReceiptEntry QWidget#frameButtons */
--
-- /* ── Purchase Order (menu 23) on a .ui (sale-bill frame) — DRAFT v48, additions to the v43 block (DRAFT: not published) ──
--    New in v48: the Revision and Approval pills beside the status pill, the one-row audit label, the quick icon strip
--    under the title, the section rules by name (two on one screen, so no shared id), the header grid with no row gap.
--    Kept from v43 (same objectNames): lblFormTitle, lblSubtitle, lblStatus, lblHint, lblCreditNote, frameFields caps,
--    the sectionTitle / sectionHint roles, totalsStrip, frameButtons. orderBody / scrollBody no longer exist (no scroll page). */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseOrderEntry QFrame#frameHeader */
-- QDialog#PurchaseOrderEntry QLabel#lblAudit { color: {{text.muted}}; font-size: 11px; padding: 5px; }
-- /* the pills: Revision, Approval (the status pill is the v43 rule) */
-- QDialog#PurchaseOrderEntry QLabel#lblRevision,
-- QDialog#PurchaseOrderEntry QLabel#lblApproval { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: {{text.muted}}; background: {{surface.alt}}; }
-- QDialog#PurchaseOrderEntry QLabel#lblRevision { color: {{info}}; background: {{info.bg}}; }
-- QDialog#PurchaseOrderEntry QLabel#lblApproval[nexTone="awaiting"] { color: {{warning}}; background: {{warning.bg}}; }
-- QDialog#PurchaseOrderEntry QLabel#lblApproval[nexTone="approved"] { color: {{success}}; background: {{success.bg}}; }
-- QDialog#PurchaseOrderEntry QLabel#lblApproval[nexTone="rejected"] { color: {{danger}}; background: {{danger.bg}}; }
-- /* the quick icon strip (as the sale bill's frameQuick) */
-- QDialog#PurchaseOrderEntry QFrame#frameQuick QToolButton { border: 1px solid {{border}}; border-radius: 6px; padding: 3px 8px; background: {{surface}}; }
-- QDialog#PurchaseOrderEntry QFrame#frameQuick QToolButton:hover { background: {{surface.alt}}; }
-- QDialog#PurchaseOrderEntry QFrame#frameQuick QToolButton:disabled { background: {{surface.alt}}; }
-- /* the section rules (THE LINES / ESTIMATED CHARGES) */
-- /* v51: + #ruleHeader, the THE HEADER section rule (PO-A, NexERP a639bc6) */
-- /* v73: cut, reaches no widget at NexERP a7db951: QDialog#PurchaseOrderEntry QFrame#ruleHeader | QDialog#PurchaseOrderEntry QFrame#ruleLines | QDialog#PurchaseOrderEntry QFrame#ruleCharges */
--
-- /* ── Party Outstanding (menu 279) — laid out as the web screen (ERP client features/reports/party-outstanding,
--    page.module.scss; pictures share/report/party-outstanding-react-ref/web_*.png), v50 (DRAFT: not published) ──
--    Built in code (party_outstanding_entry.cpp). Top to bottom: #poTitle + #poContext with the #poYear chip, the
--    #poTabs bar, the #poStrip filter card, the message lines (#poMoreSummary #poError #poHint #poBanner), six
--    poTile tiles, the page (#poBody), the #poFooter. Fixed non-brand colours (tile edges, pill tints, the grid's
--    greys) are the web's literals; the brand is {{primary}}.
--    PartyOutstandingGrid = the report's grids: EVERY colour they paint is a qproperty here (the code holds none).
--    Brand tints (the focused row, the net bar, the first two ageing bars, the key on a primary button) follow
--    the theme's primary.* tokens; the amber / orange / red / green / blue literals are not the brand. */
-- QDialog#PartyOutstandingEntry, QWidget QDialog#PartyOutstandingEntry { background-color: #F7F7F7; }
--
-- /* the title bar */
-- QDialog#PartyOutstandingEntry QLabel#poTitle { color: {{text}}; font-size: 19px; font-weight: 800; }
-- QDialog#PartyOutstandingEntry QLabel#poContext { color: {{text.muted}}; font-size: 11px; }
-- QDialog#PartyOutstandingEntry QLabel#poYear { background: #E8EEFC; color: {{info}}; font-size: 11px; font-weight: 600; border-radius: 9px; padding: 2px 9px; }
--
-- /* the tabs: muted words, the current one in the brand with a 2px underline */
-- QDialog#PartyOutstandingEntry QFrame#poTabStrip { background: transparent; border: none; border-bottom: 1px solid #E0E0E0; }
-- QDialog#PartyOutstandingEntry QTabBar#poTabs { background: transparent; }
-- QDialog#PartyOutstandingEntry QTabBar#poTabs::tab { background: transparent; color: {{text.muted}}; border: none; border-bottom: 2px solid transparent; padding: 5px 14px 6px 14px; margin-right: 3px; font-size: 13px; font-weight: 600; }
-- QDialog#PartyOutstandingEntry QTabBar#poTabs::tab:hover { color: {{text}}; background: transparent; }
-- QDialog#PartyOutstandingEntry QTabBar#poTabs::tab:selected { color: {{primary}}; border-bottom: 2px solid {{primary}}; background: transparent; }
-- QDialog#PartyOutstandingEntry QTabWidget#poBody::pane { border: none; background: transparent; top: 0px; }
--
-- /* the filter strip: one white card, labels left of their fields */
-- QDialog#PartyOutstandingEntry QFrame#poStrip { background: {{surface}}; border: 1px solid #E0E0E0; border-radius: 4px; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poFieldLabel"] { color: #6D6D6D; font-size: 12px; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poRequired"] { color: {{danger}}; font-size: 12px; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poStripHint"] { color: #7A7A7A; font-size: 11px; }
-- QDialog#PartyOutstandingEntry QFrame#poStrip QCheckBox { font-size: 12px; spacing: 5px; }
--
-- /* buttons that carry their key beside the caption (Show F5, More filters F8, Close Esc, Print Ctrl+P) */
-- QDialog#PartyOutstandingEntry QPushButton[poKeys="true"] { min-height: 18px; }
-- QDialog#PartyOutstandingEntry QPushButton[poKeys="true"] QLabel#btnText { color: {{text}}; font-size: 12px; background: transparent; }
-- QDialog#PartyOutstandingEntry QPushButton[poKeys="true"] QLabel#btnKey { color: #8A8A8A; font-size: 10px; background: transparent; }
-- QDialog#PartyOutstandingEntry QPushButton[poKeys="true"][nexRole="primary"] QLabel#btnText { color: {{on.primary}}; font-weight: bold; }
-- QDialog#PartyOutstandingEntry QPushButton[poKeys="true"][nexRole="primary"] QLabel#btnKey { color: {{primary.soft.border}}; }
-- QDialog#PartyOutstandingEntry QPushButton[poKeys="true"] QLabel#btnText:disabled,
-- QDialog#PartyOutstandingEntry QPushButton[poKeys="true"] QLabel#btnKey:disabled { color: #A8A8A8; }
--
-- /* the message lines under the strip */
-- QDialog#PartyOutstandingEntry QLabel#poMoreSummary { color: {{text.muted}}; font-size: 12px; padding: 0px 10px; }
-- QDialog#PartyOutstandingEntry QLabel#poError { background: #FBECEB; color: #8B1E17; border: 1px solid #EFB9B5; border-radius: 3px; padding: 3px 10px; font-size: 12px; }
-- QDialog#PartyOutstandingEntry QLabel#poHint { background: #EEF3FB; color: #1F4A8C; border: 1px solid #C3D4EF; border-radius: 3px; padding: 3px 10px; font-size: 12px; }
-- QDialog#PartyOutstandingEntry QLabel#poBanner { background: #FFF8E1; color: #6D4C00; border: 1px solid #F0D9A0; border-radius: 3px; padding: 3px 10px; font-size: 12px; }
--
-- /* the six tiles: a coloured left edge, an uppercase caption, the figure in the tile's colour, a muted sub-line */
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"],
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"]:hover,
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"]:pressed { background: {{surface}}; border: 1px solid #E0E0E0; border-left: 4px solid {{primary}}; border-radius: 4px; padding: 0px; text-align: left; }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"][poShortcut="true"]:hover { background: #FBFBFB; border-color: #D2D2D2; }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"][nexTone="credit"] { border-left-color: #1C7A35; }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"][nexTone="danger"] { border-left-color: #B42318; }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"][nexTone="orange"] { border-left-color: #C2410C; }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"][nexTone="amber"] { border-left-color: #B26B00; }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"][nexTone="info"] { border-left-color: #1F4FD8; }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"][nexTone="teal"] { border-left-color: #0F766E; }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"] QLabel#tileHeading { color: #6B6B6B; font-size: 10px; font-weight: 600; background: transparent; }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"] QLabel#tileValue { color: {{primary}}; font-size: 19px; font-weight: 800; background: transparent; }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"] QLabel#tileValue[nexTone="credit"] { color: #1C7A35; }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"] QLabel#tileValue[nexTone="danger"] { color: #B42318; }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"] QLabel#tileValue[nexTone="orange"] { color: #C2410C; }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"] QLabel#tileValue[nexTone="amber"] { color: #B26B00; }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"] QLabel#tileValue[nexTone="info"] { color: #1F4FD8; }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"] QLabel#tileValue[nexTone="teal"] { color: #0F766E; }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poTile"] QLabel#tileCaption { color: #7A7A7A; font-size: 10px; background: transparent; }
--
-- /* section captions: bold uppercase in the brand + a muted monospace note, a rule under */
-- QDialog#PartyOutstandingEntry QFrame[nexRole="poSectionHead"] { background: transparent; border: none; border-bottom: 1px solid #E0E0E0; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poSectionTitle"] { color: {{primary}}; font-size: 11px; font-weight: 800; background: transparent; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poSectionNote"] { color: #8A8A8A; font-family: "DejaVu Sans Mono", "Consolas", monospace; font-size: 10px; background: transparent; }
-- QDialog#PartyOutstandingEntry QLabel#poFootNote { color: #8A8A8A; font-size: 10px; padding-top: 3px; }
-- QDialog#PartyOutstandingEntry QSplitter#poSplit::handle { background: transparent; }
--
-- /* the grid's white box; the empty room below the rows says why a grid is empty */
-- QDialog#PartyOutstandingEntry QFrame[nexRole="poGridCard"] { background: {{surface}}; border: 1px solid #D8D8D8; border-radius: 3px; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poEmpty"] { color: #7A7A7A; font-size: 13px; background: transparent; }
--
-- /* the report grid (PartyOutstandingGrid): no gridlines, a thin line under each row, the web's greys */
-- PartyOutstandingGrid {
--     background-color: {{surface}};
--     border: none;
--     color: {{text}};
--     font-size: 12px;
--     qproperty-unit: 16;
--     qproperty-rowHeight: 26;
--     qproperty-cellPadding: 6;
--     qproperty-strongWeight: 700;
--     qproperty-pillFontPx: 9;
--     qproperty-toneAccent: {{primary}};
--     qproperty-toneCredit: #1C7A35;
--     qproperty-toneDanger: #B42318;
--     qproperty-toneAmber: #B26B00;
--     qproperty-toneOrange: #C2410C;
--     qproperty-toneInfo: #1F4FD8;
--     qproperty-toneTeal: #0F766E;
--     qproperty-toneMuted: #8A8A8A;
--     qproperty-pillNeutralBg: #EEEEEE;
--     qproperty-pillNeutralFg: #555555;
--     qproperty-pillDangerBg: #FDE4E1;
--     qproperty-pillCreditBg: #E1F4E6;
--     qproperty-pillAmberBg: #FFF1D6;
--     qproperty-pillAmberFg: #8A5300;
--     qproperty-pillOrangeBg: #FFE8D9;
--     qproperty-pillSalesBg: #E3ECFA;
--     qproperty-pillSalesFg: #1F4A8C;
--     qproperty-pillPurchaseBg: #EFE6FA;
--     qproperty-pillPurchaseFg: #5D2A8C;
--     qproperty-pillInfoBg: #E8EEFC;
--     qproperty-rowLine: #EEEEEE;
--     qproperty-focusRowBg: {{primary.soft}};
--     qproperty-focusRowBorder: {{primary.pressed.border}};
--     qproperty-focusRowBar: {{primary}};
--     qproperty-barFill: {{primary.pressed.border}};
--     qproperty-barCreditFill: #9FD1AC;
-- }
-- PartyOutstandingGrid::item { border: none; padding: 0px; background: transparent; }
-- PartyOutstandingGrid QHeaderView { background-color: #ECEAEA; }
-- PartyOutstandingGrid QHeaderView::section:horizontal { background-color: #ECEAEA; color: #333333; font-size: 11px; font-weight: bold; padding: 6px 6px; border: none; border-bottom: 1px solid #D0D0D0; }
-- PartyOutstandingGrid QHeaderView::section:horizontal:hover { background-color: #E2DEDE; }
-- /* the totals row under a grid */
-- PartyOutstandingGrid[nexRole="poTotals"] { background-color: #E4E2E2; font-weight: bold; border: none; qproperty-rowLine: #E4E2E2; qproperty-topLine: #CFCFCF; }
--
-- /* the party card (right of the bills) */
-- QDialog#PartyOutstandingEntry QScrollArea#poCardScroll, QDialog#PartyOutstandingEntry QWidget#poCardBody { background: transparent; border: none; }
-- QDialog#PartyOutstandingEntry QFrame#poFacts { background: {{surface}}; border: 1px solid #E0E0E0; border-radius: 4px; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poFactCap"] { color: #7A7A7A; font-size: 9px; font-weight: 600; background: transparent; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poFactVal"] { color: {{text}}; font-size: 12px; background: transparent; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poPartyHead"] { color: {{text}}; font-size: 12px; font-weight: bold; background: transparent; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poChipInfo"] { background: #E8EEFC; color: #1F4FD8; font-size: 9px; font-weight: bold; border-radius: 7px; padding: 1px 7px; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poAgeLabel"] { color: #5F5F5F; font-size: 11px; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poAgeAmount"] { color: {{text}}; font-size: 11px; }
-- QDialog#PartyOutstandingEntry QProgressBar[nexRole="poAgeBar"] { background: #F0EEEE; border: none; border-radius: 2px; min-height: 12px; max-height: 12px; }
-- QDialog#PartyOutstandingEntry QProgressBar[nexRole="poAgeBar"]::chunk { background: {{primary.soft.border}}; border-radius: 2px; }
-- QDialog#PartyOutstandingEntry QProgressBar[nexRole="poAgeBar"][poBucket="1"]::chunk { background: {{primary.pressed.border}}; }
-- QDialog#PartyOutstandingEntry QProgressBar[nexRole="poAgeBar"][poBucket="2"]::chunk { background: #B26B00; }
-- QDialog#PartyOutstandingEntry QProgressBar[nexRole="poAgeBar"][poBucket="3"]::chunk { background: #C2410C; }
-- QDialog#PartyOutstandingEntry QProgressBar[nexRole="poAgeBar"][poBucket="4"]::chunk { background: #B42318; }
-- QDialog#PartyOutstandingEntry QFrame#poNetBlock { background: transparent; border: none; border-top: 1px solid #E2E2E2; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poNetMuted"] { color: #8A8A8A; font-size: 12px; background: transparent; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poNetCredit"] { color: #1C7A35; font-size: 12px; background: transparent; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poNetTotalLabel"] { color: {{text}}; font-size: 12px; font-weight: 800; background: transparent; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poNetTotal"] { color: {{text}}; font-size: 17px; font-weight: 800; background: transparent; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poNetTotal"][nexTone="accent"] { color: {{primary}}; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poNetTotal"][nexTone="credit"] { color: #1C7A35; }
-- QDialog#PartyOutstandingEntry QFrame#poPdcItem { background: #E9EFFD; border: none; border-radius: 3px; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poPdcText"] { color: #1F4FD8; font-size: 12px; font-weight: 600; background: transparent; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poPdcNote"] { color: #7A7A7A; font-size: 11px; background: transparent; }
--
-- /* Bill-wise: the "due on" chip and the link beside it */
-- QDialog#PartyOutstandingEntry QLabel#poDueOn { background: #E8EEFC; color: #1F4FD8; font-size: 9px; font-weight: bold; border-radius: 7px; padding: 1px 8px; }
-- QDialog#PartyOutstandingEntry QPushButton#poLinkButton,
-- QDialog#PartyOutstandingEntry QPushButton#poLinkButton:hover,
-- QDialog#PartyOutstandingEntry QPushButton#poLinkButton:focus { background: transparent; border: none; padding: 0px 2px; color: {{text}}; font-size: 12px; font-weight: 600; text-decoration: underline; }
--
-- /* Group / area summary: the segmented Group-by switch */
-- QDialog#PartyOutstandingEntry QFrame#poSegmented { background: {{surface}}; border: 1px solid #C9C9C9; border-radius: 4px; }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poSegment"],
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poSegment"]:hover,
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poSegment"]:focus { background: {{surface}}; color: {{text}}; border: none; border-right: 1px solid #D6D6D6; border-radius: 0px; padding: 3px 12px; font-size: 12px; font-weight: normal; }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poSegment"][poLast="true"] { border-right: none; }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poSegment"]:checked { background: {{primary}}; color: {{on.primary}}; }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poSegment"]:disabled { background: {{surface}}; color: #B0B0B0; }
--
-- /* Due calendar: the overdue lump, the weekday heads, the day boxes (darker teal for more bills) */
-- QDialog#PartyOutstandingEntry QFrame#poOverdueLump { background: #FFF7F6; border: 1px solid #EFB9B5; border-left: 4px solid #B42318; border-radius: 4px; }
-- QDialog#PartyOutstandingEntry QLabel#poLumpHead { color: {{text}}; font-size: 12px; background: transparent; }
-- QDialog#PartyOutstandingEntry QLabel#poLumpAmount { color: #B42318; font-size: 17px; font-weight: bold; background: transparent; }
-- QDialog#PartyOutstandingEntry QLabel#poLumpBills { color: #8A8A8A; font-size: 11px; background: transparent; }
-- QDialog#PartyOutstandingEntry QScrollArea#poCalScroll, QDialog#PartyOutstandingEntry QWidget#poCalBody { background: transparent; border: none; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poCalHead"] { color: #6B6B6B; font-size: 10px; font-weight: bold; background: transparent; }
-- QDialog#PartyOutstandingEntry QFrame[nexRole="poCalDay"],
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poCalDay"],
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poCalDay"]:hover { background: {{surface}}; border: 1px solid #E3E3E3; border-radius: 3px; padding: 0px; text-align: left; }
-- QDialog#PartyOutstandingEntry QFrame[nexRole="poCalDay"][poToday="true"],
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poCalDay"][poToday="true"] { border-color: {{primary}}; }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poCalDay"][poShade="1"] { background: rgba(15, 118, 110, 0.18); }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poCalDay"][poShade="2"] { background: rgba(15, 118, 110, 0.31); }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poCalDay"][poShade="3"] { background: rgba(15, 118, 110, 0.45); }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poCalDay"][poShade="4"] { background: rgba(15, 118, 110, 0.60); }
-- QDialog#PartyOutstandingEntry QPushButton[nexRole="poCalDay"]:focus { border: 2px solid #0F766E; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poCalDate"] { color: #6B6B6B; font-size: 10px; font-weight: bold; background: transparent; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poCalAmount"] { color: {{text}}; font-size: 12px; font-weight: bold; background: transparent; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poCalBills"] { color: {{text}}; font-size: 10px; background: transparent; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poCalDate"][poShade="3"], QDialog#PartyOutstandingEntry QLabel[nexRole="poCalDate"][poShade="4"] { color: #E6F2F1; }
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poCalAmount"][poShade="3"], QDialog#PartyOutstandingEntry QLabel[nexRole="poCalAmount"][poShade="4"],
-- QDialog#PartyOutstandingEntry QLabel[nexRole="poCalBills"][poShade="3"], QDialog#PartyOutstandingEntry QLabel[nexRole="poCalBills"][poShade="4"] { color: #FFFFFF; }
--
-- /* the footer: key hints left (keys in bold), actions right */
-- QDialog#PartyOutstandingEntry QFrame#poFooter { background: transparent; border: none; border-top: 1px solid #E0E0E0; }
-- QDialog#PartyOutstandingEntry QLabel#poKeyHints { color: #6B6B6B; font-size: 11px; background: transparent; }
--
-- /* More filters (F8): the web's popup */
-- QDialog#PartyOutstandingMore { background-color: {{surface}}; font-size: 13px; }
-- QDialog#PartyOutstandingMore QLabel#moreHead { color: {{primary}}; font-size: 13px; font-weight: 800; padding: 9px 14px; border-bottom: 1px solid #E5E5E5; }
-- QDialog#PartyOutstandingMore QLabel[nexRole="moreNote"] { color: #7A7A7A; font-size: 11px; }
-- QDialog#PartyOutstandingMore QFrame#moreFoot { border: none; border-top: 1px solid #E5E5E5; }
--
-- /* What settled a bill (Alt+F1 / the ▾) */
-- QDialog#PartyOutstandingHistory { background-color: #F7F7F7; }
-- QDialog#PartyOutstandingHistory QLabel#historyHead { color: {{text}}; font-size: 12px; font-weight: bold; padding: 2px 0px 4px 0px; }
-- QDialog#PartyOutstandingHistory QLabel#historyHint { color: #1F4A8C; font-size: 12px; }
-- QDialog#PartyOutstandingHistory QLabel#historyWarning { color: #B26B00; font-size: 12px; }
-- QDialog#PartyOutstandingHistory QFrame[nexRole="poGridCard"] { background: {{surface}}; border: 1px solid #D8D8D8; border-radius: 3px; }
-- QDialog#PartyOutstandingHistory QPushButton[poKeys="true"] QLabel#btnText { color: {{text}}; font-size: 12px; background: transparent; }
-- QDialog#PartyOutstandingHistory QPushButton[poKeys="true"] QLabel#btnKey { color: #8A8A8A; font-size: 10px; background: transparent; }
--
-- /* ═══ v51 (2026-11-04): Audit Logs (106) / Day Book Detail (181), the 10-31 Qt parity screens, in NexERP main since 11-02 (b093677) — from share/theme/block-audit-logs-and-daybook.qss ═══ */
-- /* ═══════════════════════════════════════════════════════════════════════
--    Audit Logs (menu 106) + its event popup, and the Account Day Summary
--    (menu 284 / 181) with its new Vouchers tab — 2026-10-31.
--
--    Grid chips and row looks are QssLook prototypes: hidden QLabels named
--    after the look (auditNew, dbChipSales, rowCancelled, …), children of the
--    screen; the delegate renders the label (a chip) or borrows its font and
--    colour (a text look). So every rule for a look is a QLabel#<look> rule.
--    Placeholders: only those already used in v49. Literals are the web's own
--    tones where the theme has no token (violet, teal, grey).
--
--    Roles are the screens' OWN (alCap, alPreset, dsMuted, dsCap), never the
--    generic cap / muted: a voucher drilled from the Day Summary (Expense,
--    Receipt, Payment, the register) is a child of that dialog, so a
--    QDialog#AccountDaySummaryEntry QLabel[nexRole="cap"] rule would restyle
--    its captions too. Without this block the screens still read: each look
--    falls back to a theme token colour in code (QssLook::Fallback — the
--    "no tender" red, the type chips as bold coloured text, the cancelled
--    strike).
--    ═══════════════════════════════════════════════════════════════════════ */
--
-- /* ── Audit Logs ───────────────────────────────────────────────────────── */
-- QDialog#AuditLogsEntry QLabel#lblSubtitle { color: {{text.muted}}; font-size: 12px; }
-- QDialog#AuditLogsEntry QLabel#lblCount { color: {{text.muted}}; font-size: 12px; padding-left: 6px; }
-- QDialog#AuditLogsEntry QFrame#frameFilters { background: {{surface}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#AuditLogsEntry QLabel[nexRole="alCap"] { color: {{text.muted}}; font-size: 11px; font-weight: bold; }
-- QDialog#AuditLogsEntry QPushButton[nexRole="alPreset"] {
--     padding: 5px 12px; min-width: 0px; border: 1px solid {{border}}; border-radius: 0px;
--     background: {{surface}}; color: {{text}}; font-size: 11px; font-weight: normal; }
-- QDialog#AuditLogsEntry QPushButton[nexRole="alPreset"]:hover { background: {{primary.soft}}; border-color: {{primary.soft.border}}; }
-- QDialog#AuditLogsEntry QPushButton[nexRole="alPreset"][nexTone="active"] {
--     background: {{primary}}; border-color: {{primary.pressed.border}}; color: {{on.primary}}; font-weight: bold; }
-- QDialog#AuditLogsEntry QLabel#lblFilterNote { color: {{danger}}; font-size: 11px; font-weight: bold; }
-- QDialog#AuditLogsEntry NexDateEdit[nexTone="danger"] QLineEdit { border: 1px solid {{danger}}; }
-- QDialog#AuditLogsEntry QFrame#frameError { background: {{danger.bg}}; border: 1px solid {{danger}}; border-radius: 4px; }
-- QDialog#AuditLogsEntry QLabel#lblError { color: {{danger}}; font-weight: bold; }
-- QDialog#AuditLogsEntry QLabel#lblErrorDetail { color: {{text.muted}}; font-size: 10px; }
-- QDialog#AuditLogsEntry QLabel#lblShowing,
-- QDialog#AuditLogsEntry QLabel#lblPage { color: {{text.muted}}; font-size: 12px; }
-- QDialog#AuditLogsEntry QPushButton#btnPrevPage,
-- QDialog#AuditLogsEntry QPushButton#btnNextPage { min-width: 0px; padding: 3px 10px; font-weight: bold; }
--
-- /* the action badge: in the grid (QssLook) and on the event popup (nexTone) */
-- QDialog#AuditLogsEntry QLabel#auditNew, QDialog#AuditLogsEntry QLabel#auditUpdate,
-- QDialog#AuditLogsEntry QLabel#auditApprove, QDialog#AuditLogsEntry QLabel#auditCancel,
-- QDialog#AuditLogsEntry QLabel#auditNeutral, QDialog#AuditEventDialog QLabel#auditBadge {
--     padding: 1px 7px; border: 1px solid {{border}}; border-radius: 2px; font-size: 10px; font-weight: bold; }
-- QDialog#AuditLogsEntry QLabel#auditNew,
-- QDialog#AuditEventDialog QLabel#auditBadge[nexTone="new"] { background: {{success.bg}}; color: {{success}}; border-color: #c4dfc9; }
-- QDialog#AuditLogsEntry QLabel#auditUpdate,
-- QDialog#AuditEventDialog QLabel#auditBadge[nexTone="update"] { background: {{warning.bg}}; color: {{warning}}; border-color: #e8d6a8; }
-- QDialog#AuditLogsEntry QLabel#auditApprove,
-- QDialog#AuditEventDialog QLabel#auditBadge[nexTone="approve"] { background: {{info.bg}}; color: {{info}}; border-color: #bfd8f2; }
-- QDialog#AuditLogsEntry QLabel#auditCancel,
-- QDialog#AuditEventDialog QLabel#auditBadge[nexTone="cancel"] { background: {{danger.bg}}; color: {{danger}}; border-color: #e8c5c2; }
-- QDialog#AuditLogsEntry QLabel#auditNeutral,
-- QDialog#AuditEventDialog QLabel#auditBadge[nexTone="neutral"] { background: {{surface.alt}}; color: {{text}}; }
--
-- /* the grid's text looks */
-- QDialog#AuditLogsEntry QLabel#userMuted { color: {{text.muted}}; }
-- QDialog#AuditLogsEntry QLabel#screenId { color: {{text.muted}}; font-family: "Consolas", "Courier New", monospace; font-size: 11px; }
-- QDialog#AuditLogsEntry QLabel#cellMono { color: {{text}}; font-family: "Consolas", "Courier New", monospace; font-size: 12px; }
-- QDialog#AuditLogsEntry QLabel#diffToggle { color: {{primary}}; font-weight: bold; }
-- QDialog#AuditLogsEntry QLabel#noDiff,
-- QDialog#AuditLogsEntry QLabel#stateCell { color: {{text.muted}}; }
--
-- /* the change opened inline, and the popup's table */
-- QDialog#AuditLogsEntry QFrame#auditInlineDetail { background: {{surface.alt}}; border: none; }
-- QDialog#AuditLogsEntry QTableWidget#tblInlineDiff { background: {{surface}}; border: 1px solid {{border}}; }
-- QDialog#AuditLogsEntry QLabel#lblDetailMeta { color: {{text.muted}}; font-size: 11px; }
-- QDialog#AuditLogsEntry QLabel#diffField, QDialog#AuditEventDialog QLabel#diffField { color: {{text}}; font-weight: bold; }
-- QDialog#AuditLogsEntry QLabel#diffOld, QDialog#AuditEventDialog QLabel#diffOld {
--     color: {{danger}}; font-family: "Consolas", "Courier New", monospace; font-size: 12px; }
-- QDialog#AuditLogsEntry QLabel#diffNew, QDialog#AuditEventDialog QLabel#diffNew {
--     color: {{success}}; font-family: "Consolas", "Courier New", monospace; font-size: 12px; font-weight: bold; }
-- QDialog#AuditLogsEntry QLabel#diffValue, QDialog#AuditEventDialog QLabel#diffValue {
--     color: {{text}}; font-family: "Consolas", "Courier New", monospace; font-size: 12px; }
--
-- /* ── the event popup ──────────────────────────────────────────────────── */
-- QDialog#AuditEventDialog { background: {{surface}}; }
-- QDialog#AuditEventDialog QLabel#lblEventTitle { font-size: 15px; font-weight: bold; color: {{text}}; }
-- QDialog#AuditEventDialog QLabel#lblEventId,
-- QDialog#AuditEventDialog QLabel#kvScreenId { color: {{text.muted}}; font-family: "Consolas", "Courier New", monospace; font-size: 11px; }
-- QDialog#AuditEventDialog QLabel#kvKey { color: {{text.muted}}; font-size: 11px; font-weight: bold; }
-- QDialog#AuditEventDialog QLabel#kvValue { color: {{text}}; }
-- QDialog#AuditEventDialog QLabel#lblSectionTitle {
--     color: {{text}}; font-weight: bold; padding: 4px 0px; border-bottom: 1px solid {{border}}; }
-- QDialog#AuditEventDialog QLabel#lblEventHint,
-- QDialog#AuditEventDialog QLabel#lblEventEmpty { color: {{text.muted}}; font-size: 11px; }
-- QDialog#AuditEventDialog QTableWidget#tblEventDiff { border: 1px solid {{border}}; }
--
-- /* ── Account Day Summary (284 / 181) ──────────────────────────────────── */
-- QDialog#AccountDaySummaryEntry QLabel[nexRole="dsMuted"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#AccountDaySummaryEntry QLabel[nexRole="dsCap"] { color: {{text.muted}}; font-size: 11px; font-weight: bold; }
-- QDialog#AccountDaySummaryEntry QFrame#frameStrip { background: {{surface}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#AccountDaySummaryEntry QToolButton#btnPrevDay,
-- QDialog#AccountDaySummaryEntry QToolButton#btnNextDay {
--     padding: 3px 7px; border: 1px solid {{border}}; border-radius: 4px; background: {{surface}}; color: {{text}}; }
-- QDialog#AccountDaySummaryEntry QToolButton#btnPrevDay:hover,
-- QDialog#AccountDaySummaryEntry QToolButton#btnNextDay:hover { background: {{primary.soft}}; border-color: {{primary.soft.border}}; }
-- QDialog#AccountDaySummaryEntry QLabel#lblCheckError[nexTone="danger"] { color: {{danger}}; font-weight: bold; }
-- QDialog#AccountDaySummaryEntry QPushButton#btnDrafts[nexTone="active"],
-- QDialog#AccountDaySummaryEntry QPushButton#btnLegs[nexTone="active"] {
--     background: {{primary.soft}}; border: 1px solid {{primary.soft.border}}; color: {{primary}}; font-weight: bold; }
-- QDialog#AccountDaySummaryEntry QFrame#frameVouchersError { background: {{danger.bg}}; border: 1px solid {{danger}}; border-radius: 4px; }
-- QDialog#AccountDaySummaryEntry QLabel#lblVouchersError { color: {{danger}}; font-weight: bold; }
-- QDialog#AccountDaySummaryEntry QLabel#lblVouchersErrorDetail { color: {{text.muted}}; font-size: 10px; }
-- QDialog#AccountDaySummaryEntry QLabel#lblVouchersFoot,
-- QDialog#AccountDaySummaryEntry QLabel#lblDraftNote { color: {{text.muted}}; font-size: 12px; }
-- QDialog#AccountDaySummaryEntry QLabel#lblVouchersTotal { color: {{text}}; font-weight: bold; }
--
-- /* the voucher list: a QTreeWidget (legs fold under a voucher), the grids' look */
-- QDialog#AccountDaySummaryEntry QTreeWidget#treeVouchers {
--     background-color: {{table.row}}; alternate-background-color: {{table.row.alt}};
--     border: 1px solid #CBD0D7; color: {{text}}; outline: 0;
--     selection-background-color: {{table.selected}}; selection-color: {{table.selected.fg}}; }
-- QDialog#AccountDaySummaryEntry QTreeWidget#treeVouchers::item { padding: 0px 6px; min-height: 26px; border: none; }
-- QDialog#AccountDaySummaryEntry QTreeWidget#treeVouchers::item:selected { background-color: {{table.selected}}; color: {{table.selected.fg}}; }
--
-- /* the type chip, by the voucher type's nature */
-- QDialog#AccountDaySummaryEntry QLabel#dbChipSales, QDialog#AccountDaySummaryEntry QLabel#dbChipReceipt,
-- QDialog#AccountDaySummaryEntry QLabel#dbChipPayment, QDialog#AccountDaySummaryEntry QLabel#dbChipContra,
-- QDialog#AccountDaySummaryEntry QLabel#dbChipJournal, QDialog#AccountDaySummaryEntry QLabel#dbChipNote,
-- QDialog#AccountDaySummaryEntry QLabel#dbChipPurchase, QDialog#AccountDaySummaryEntry QLabel#dbChipStock,
-- QDialog#AccountDaySummaryEntry QLabel#dbChipNeutral, QDialog#AccountDaySummaryEntry QLabel#dbChipReversal {
--     padding: 1px 8px; border-radius: 8px; font-size: 10px; font-weight: bold; }
-- QDialog#AccountDaySummaryEntry QLabel#dbChipSales,
-- QDialog#AccountDaySummaryEntry QLabel#dbChipContra   { background: {{info.bg}}; color: {{info}}; }
-- QDialog#AccountDaySummaryEntry QLabel#dbChipReceipt  { background: {{success.bg}}; color: {{success}}; }
-- QDialog#AccountDaySummaryEntry QLabel#dbChipPayment  { background: {{danger.bg}}; color: {{danger}}; }
-- QDialog#AccountDaySummaryEntry QLabel#dbChipJournal  { background: #ede9fe; color: #6d28d9; }
-- QDialog#AccountDaySummaryEntry QLabel#dbChipNote     { background: #dcf3f0; color: #0f766e; }
-- QDialog#AccountDaySummaryEntry QLabel#dbChipPurchase { background: {{warning.bg}}; color: {{warning}}; }
-- QDialog#AccountDaySummaryEntry QLabel#dbChipStock,
-- QDialog#AccountDaySummaryEntry QLabel#dbChipNeutral  { background: #f1f3f5; color: #4b5563; }
-- QDialog#AccountDaySummaryEntry QLabel#dbChipReversal { background: {{danger}}; color: {{on.primary}}; }
--
-- /* row looks: a cancelled original struck through, its mirror grey, a draft's amount */
-- QDialog#AccountDaySummaryEntry QLabel#rowCancelled { color: #9ca3af; text-decoration: line-through; }
-- QDialog#AccountDaySummaryEntry QLabel#rowReversal { color: #4b5563; }
-- QDialog#AccountDaySummaryEntry QLabel#rowDraftNum { color: #9ca3af; }
-- QDialog#AccountDaySummaryEntry QLabel#draftTag { color: {{warning}}; font-style: italic; font-size: 10px; }
-- QDialog#AccountDaySummaryEntry QLabel#mutedCell { color: {{text.muted}}; }
-- QDialog#AccountDaySummaryEntry QLabel#rowLeg { color: #4b5563; font-size: 12px; }
-- QDialog#AccountDaySummaryEntry QLabel#legRole { color: {{text.muted}}; font-size: 11px; }
-- QDialog#AccountDaySummaryEntry QLabel#legToggle { color: {{text.muted}}; font-weight: bold; }
-- QDialog#AccountDaySummaryEntry QLabel#emptyState { color: {{text.muted}}; }
-- /* By tender: a "no tender" group that moved money */
-- QDialog#AccountDaySummaryEntry QLabel#tenderNone { color: {{danger}}; }
--
-- /* ═══ v51 (2026-11-04): Customer / Item Templates (160 / 161), the 10-31 Qt parity screens, in NexERP main since 11-02 (b093677) — from share/theme/block-templates.qss ═══ */
-- /* ── Customer Template (menu 160) + Item Template (menu 161) ────────────────
--    One screen, QDialog#MasterTemplateEntry (src/modules/admin/settings/
--    master_template_entry.ui), built from the web's /master/customer-template
--    and /master/item-template modal: a white form panel, an uppercase section
--    bar per group, two columns of caption + control. Title, subtitle, Save and
--    the inputs keep the generic rules (lblTitle / lblSubTitle classes,
--    QPushButton#btnSave, QLineEdit …). */
-- QDialog#MasterTemplateEntry QScrollArea#scrollForm { background: {{surface}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#MasterTemplateEntry QWidget#formBody { background: {{surface}}; }
-- QDialog#MasterTemplateEntry QLabel#templateSection { background: {{surface.alt}}; border: 1px solid {{border}}; color: {{text.muted}}; font-weight: bold; letter-spacing: 0.5px; padding: 5px 12px; }
-- QDialog#MasterTemplateEntry QLabel[nexRole="fieldCaption"] { color: {{text}}; padding-left: 4px; }
-- QDialog#MasterTemplateEntry QLabel#lblScope { background: {{primary.soft}}; border: 1px solid {{primary.soft.border}}; border-radius: 10px; color: {{primary}}; font-weight: bold; padding: 3px 12px; }
-- QDialog#MasterTemplateEntry QLabel#lblStatus { color: {{text.muted}}; }
-- QDialog#MasterTemplateEntry QLabel#lblStatus[nexTone="ok"] { color: {{success}}; font-weight: bold; }
-- QDialog#MasterTemplateEntry QLabel#lblStatus[nexTone="error"] { color: {{danger}}; font-weight: bold; }
-- QDialog#MasterTemplateEntry QCheckBox { spacing: 8px; }
--
-- /* ═══ v51 (2026-11-04): Purchase Entry F12 batches / serials popup (PE-14, COM-08), NexERP a639bc6 — from share/theme/block-purchase-alloc-popup-1104.qss ═══ */
-- /* ── F12 batches / serials (PurchaseAllocDialog) — popup on Purchase Entry v2, inline panel on GRN / Shortage — DRAFT 11-04 (not published) ──
--    Plan purchase/plan-purchase-entry-list-2026-11-04.md COM-08 / PE-14 (W1d). For the next seed-template-vNN.qss.
--    The Σ line is a plain QLabel#lblAllocSum (the popup's footer, the inline panel's head); the code only sets
--    nexTone = good (adds up) | bad (does not) — no colour in code. The popup itself is QDialog#PurchaseAllocDialog
--    [nexRole="allocPopup"] (the inline panel keeps [nexRole="allocPanel"] and its per-screen rules). */
-- QDialog#PurchaseAllocDialog[nexRole="allocPopup"] { background: {{surface}}; }
-- QDialog#PurchaseAllocDialog QLabel#lblAllocSum { color: {{text}}; font-weight: bold; font-size: 12px; }
-- QDialog#PurchaseAllocDialog QLabel#lblAllocSum[nexTone="good"] { color: {{success}}; }
-- QDialog#PurchaseAllocDialog QLabel#lblAllocSum[nexTone="bad"] { color: {{danger}}; font-weight: normal; }
--
-- /* ═══ v51 (2026-11-04): shared purchase pieces (COM-01..10): last-purchases popup, transport fields, Clear, NexERP a639bc6 — from share/theme/block-purchase-common-1104.qss ═══ */
-- /* ── Purchase shared pieces, W1c of plan-purchase-entry-list-2026-11-04 (COM-04 / PE-04 / PE-23), DRAFT: not published ──
--    For the next seed template (v51 = v50 + the 11-04 blocks). Nothing here is in code: the dialogs only carry
--    objectNames / nexRole, and look as below once this block is in the template.
--    - QDialog#PurchaseItemHistoryDialog (COM-04, purchase_quick.cpp): the "Last purchases — item · unit" title
--      (QLabel#lblHistoryTitle, nexRole dlgTitle = 18px app-wide, the mockup draws it smaller), the two ticks, the grid
--      (NexApiTableView#tblItemHistory, the grid look stays the theme's own), the footer keys line (QLabel#lblHistoryHint,
--      nexRole dlgMuted — already styled app-wide).
--    - QDialog#PurchaseTransportDialog (PE-04, purchase_parts.cpp): rows now sit with no vertical gap (layout, code), so
--      the fields keep a 26px height to read as one column; Clear is mouse only and drawn quiet (the mockup's grey).
--    - QDialog#PurchaseAttachDialog (PE-23): QLabel#lblHint now carries nexRole dlgMuted (no new rule needed). */
-- QDialog#PurchaseItemHistoryDialog QLabel#lblHistoryTitle { color: {{text}}; font-size: 14px; font-weight: bold; padding: 2px 0 4px 0; }
-- QDialog#PurchaseItemHistoryDialog QCheckBox { color: {{text}}; font-size: 12px; spacing: 6px; }
-- QDialog#PurchaseItemHistoryDialog QLabel#lblHistoryHint { color: {{text.muted}}; font-size: 11px; padding-top: 4px; }
--
-- QDialog#PurchaseTransportDialog QLineEdit,
-- QDialog#PurchaseTransportDialog QComboBox { min-height: 26px; }
-- QDialog#PurchaseTransportDialog QPushButton#btnTransportClear { color: {{text.muted}}; background: {{surface.alt}}; border: 1px solid {{border}}; }
--
-- /* ═══ v51 (2026-11-04): main window keys (MW-1..3): Alt+1..7 hints on the module buttons, NexERP a639bc6 — from share/theme/block-main-window-keys-1104.qss ═══ */
-- /* Main window keys (2026-11-04, plan-po-return-mainwindow-2026-11-04.md MW-1,
--    purchase/main_window_keys_ui_mockup.png): Alt+1 … Alt+7 under each module
--    button. Goes after Part B's "Module buttons" rules (later rules win).
--    - MenuWindow::buildModuleBox puts every module button in QFrame#moduleKeyBox
--      with QLabel#moduleKeyHint ("Alt+2") under it; the box is [nexTone="open"]
--      while that module's menu is down.
--    - The COLUMN carries the hover / open light (the mockup's lit Purchase), so the
--      button inside drops its own background and underline.
--    - The bar stays 64 px: box margin 3 + button (icon 22, name) + hint 14 + 3. */
--
-- MenuWindow QFrame#moduleKeyBox { background: transparent; border: none; border-radius: 6px; margin: 3px 0px; }
-- MenuWindow QFrame#moduleKeyBox:hover { background-color: {{primary.softer}}; }
-- MenuWindow QFrame#moduleKeyBox[nexTone="open"] { background-color: {{primary.soft}}; }
--
-- MenuWindow QFrame#moduleKeyBox QToolButton[class="menuButton"],
-- MenuWindow QFrame#moduleKeyBox QToolButton[class="menuButton"]:hover,
-- MenuWindow QFrame#moduleKeyBox QToolButton[class="menuButton"]:pressed,
-- MenuWindow QFrame#moduleKeyBox QToolButton[class="menuButton"][popupMode="1"]:pressed {
--     background: transparent;
--     border: none;
--     padding: 2px 14px 0px 14px;
-- }
-- MenuWindow QFrame#moduleKeyBox QToolButton[class="menuButton"]:hover,
-- MenuWindow QFrame#moduleKeyBox QToolButton[class="menuButton"]:pressed { color: {{primary}}; }
--
-- /* The key, small grey text under the name (v57: no chip behind it) */
-- MenuWindow QLabel#moduleKeyHint {
--     color: {{text.muted}};
--     background-color: transparent;
--     border: none;
--     border-radius: 4px;
--     font-size: 9px;
--     font-weight: 600;
--     padding: 0px 6px;
--     margin: 0px 0px 3px 0px;
--     min-height: 13px;
--     max-height: 13px;
-- }
--
-- /* ═══ v51 (2026-11-04): Purchase Entry v2 (menu 24) incl. 24 px line rows (D30), NexERP a639bc6; supersedes the never-published 11-02 Purchase Entry quick-bar / totals-strip block — from share/theme/block-purchase-invoice-v2-1104.qss ═══ */
-- /* ── Purchase Entry v2 (menu 24) — plan-purchase-entry-list-2026-11-04 §5.1 / §5.4, W1b (NexERP feature/pi-v2-screen-1104) ──
--    NOT PUBLISHED. For the next seed-template-vNN.qss, inside the QDialog#PurchaseInvoiceEntry block.
--    Supersedes the unpublished 11-02 block-purchase-entry-ux-next.qss (frameQuick + totalsStrip rules): the screen now
--    shows QFrame#frameTotals; QFrame#totalsStrip is a hidden twin for old tests only and needs no rule.
--    Also no longer has widgets (can go from the live block): QLabel[nexRole="sectionTitle"] / [nexRole="sectionHint"] /
--    QFrame#sectionRule, QLineEdit#txtTransport:read-only (replaced below), QFrame#totalsBox, moreCaption / moreChip.
--    Tokens only, no colour literals. */
--
-- /* 1. title band: the quick bar (COM-11, 32 × 32 so the band is one row at 1366) · created / modified over the pill */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseInvoiceEntry QFrame#frameQuick QToolButton */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseInvoiceEntry QFrame#frameQuick QToolButton:hover */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseInvoiceEntry QFrame#frameQuick QToolButton:disabled */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseInvoiceEntry QLabel#lblAudit */
--
-- /* 2. header: 3 rows × 4 pairs, no vertical gap; the fields 27 px (plan §5.1: 81 px for the three rows) — the template's
--       5 px field padding makes them 31 px, which costs the lines 12 px (PE-30) */
-- QDialog#PurchaseInvoiceEntry QFrame#frameFields QLabel[cap="true"] { color: {{text.muted}}; padding-right: 2px; }
-- QDialog#PurchaseInvoiceEntry QFrame#frameFields QLineEdit,
-- QDialog#PurchaseInvoiceEntry QFrame#frameFields QComboBox { padding-top: 3px; padding-bottom: 3px; }
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseInvoiceEntry QLineEdit#txtCreditDays QLabel#lblDue */
--
-- /* 3. the pill row (D8 / D9, PE-09 / PE-26): Place of supply · Source ▾ · Transport ▾ · RCM — beside the supplier chips */
-- QDialog#PurchaseInvoiceEntry QWidget#framePills QLabel[nexRole="pill"] { font-size: 11px; font-weight: bold; padding: 2px 10px; border-radius: 10px; background: {{surface}}; border: 1px solid {{border}}; color: {{text}}; }
-- QDialog#PurchaseInvoiceEntry QWidget#framePills QLabel[nexRole="pill"][nexTone="teal"] { background: {{success.bg}}; color: {{success}}; border: none; padding: 3px 10px; }
-- QDialog#PurchaseInvoiceEntry QWidget#framePills QLabel[nexRole="pill"][nexTone="warning"] { background: {{warning.bg}}; color: {{warning}}; border: none; padding: 3px 10px; }
-- QDialog#PurchaseInvoiceEntry QComboBox#cboSource { font-size: 11px; font-weight: bold; padding: 2px 6px 2px 10px; border-radius: 10px; border: none; background: {{primary.soft}}; color: {{primary}}; min-height: 16px; }
-- QDialog#PurchaseInvoiceEntry QComboBox#cboSource::drop-down { border: none; width: 14px; }
-- QDialog#PurchaseInvoiceEntry QComboBox#cboSource:disabled { color: {{primary}}; }
-- QDialog#PurchaseInvoiceEntry QLineEdit#txtTransport,
-- QDialog#PurchaseInvoiceEntry QLineEdit#txtTransport:read-only { font-size: 11px; font-weight: bold; padding: 1px 8px; border-radius: 10px; border: 1px solid {{border}}; background: {{surface}}; color: {{text}}; min-height: 16px; }
-- QDialog#PurchaseInvoiceEntry QLineEdit#txtTransport:disabled { color: {{text.muted}}; }
--
-- /* 4. the lines: two-line headings with a tight padding (plan §5.2: 32 px for the heading) */
-- QDialog#PurchaseInvoiceEntry NexTable#tblLines QHeaderView::section:horizontal { padding-top: 1px; padding-bottom: 1px; }
-- /* 4b. the lines at 24 px rows (D30, user 11-04): 11 rows at 1366 × 668, as the mockup planned. This grid ONLY: the charges
--        grid and every other grid keep the install's Ui/DefaultRowHeight (appconfig.ini, 28 here). NexTable reads
--        qproperty-rowHeight from NexERP fix/shared-qt-1104 on; a build before it logs "does not have a property named
--        rowHeight" and keeps 28. */
-- QDialog#PurchaseInvoiceEntry NexTable#tblLines { qproperty-rowHeight: 24; }
--
-- /* 5. the item strip stays one line (its text is cut, never wrapped) */
-- QDialog#PurchaseInvoiceEntry QLabel#lblItemContext { padding: 3px 12px; }
--
-- /* 6. the totals frame (§5.4, PE-35), the same height as the charges beside it */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseInvoiceEntry QFrame#frameTotals */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel */
-- /* v80 FOLLOW-UP 17-12 (gate-v79 section 5; roles-kit/README.txt): this frame's labels carry the form's own values (totalCap, totalValue, netValue, totalMuted, itcPill, diffPill - B2's held H3 / H7
--    rules below), so no role rule reaches them; since v79 folded the part above, their palette's Window / Base was the
--    application default (0 px: a QLabel paints no background unless it autofills). This gives them the role clearBg's
--    background-color:transparent, scoped to the frame: v78's background on v78's widgets exactly, under every held
--    role / tone rule of the frame, (2,1,3) and up, so the pills keep theirs (build-v80/check_v80.txt section F). */
-- QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel { background-color: transparent; }
-- QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel[nexRole="totalCap"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel#lblNetCap { font-weight: bold; letter-spacing: 1px; }
-- QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel[nexRole="netValue"] { color: {{text}}; font-size: 20px; font-weight: bold; }
-- QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel[nexRole="totalValue"] { color: {{text}}; }
-- QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel[nexRole="totalValue"][nexTone="muted"] { color: {{text.muted}}; }
-- QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel[nexRole="totalMuted"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel[nexRole="diffPill"],
-- QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel[nexRole="itcPill"] { font-size: 11px; font-weight: bold; padding: 2px 8px; border-radius: 9px; }
-- QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel[nexTone="good"] { background: {{success.bg}}; color: {{success}}; }
-- QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel[nexTone="bad"] { background: {{danger.bg}}; color: {{danger}}; }
-- QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLabel[nexTone="warn"] { background: {{warning.bg}}; color: {{warning}}; }
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseInvoiceEntry QFrame#frameTotals QFrame#totalsRule | QDialog#PurchaseInvoiceEntry QFrame#frameTotals QFrame#totalsRuleH */
-- QDialog#PurchaseInvoiceEntry QFrame#frameTotals QLineEdit[nexRole="totalEdit"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 3px; padding: 0px 4px; max-width: 110px; }
--
-- /* 7. the footer: the hint sits left of the buttons until COM-09's one-line warnings summary replaces it (W3) */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseInvoiceEntry QWidget#frameButtons QLabel#lblHint */
--
-- /* ═══ v52 (2026-11-04): the user's UI list of 11-04 — the main window's top bar tint and ONE Company | Branch | Acc. Year |
--    User box at its right edge, the Purchase Transport popup's field height. NexERP main (uncommitted on 11-04) ═══
--    Code that goes with it (no colours in code):
--    - MenuWindow::buildToolMenuBar: QWidget#toolbarPushRight, an expanding gap before QFrame#frameRightSelectors, holds the
--      selector box at the bar's right edge, 10 px off it (QWidget#toolbarEndGap) — plain widgets, nothing to style (item 1.2).
--    - MenuWindow::setupUserBox: QFrame#userBox is now the fourth segment INSIDE QFrame#frameRightSelectors (item 1.3).
--    - Purchase Entry: the quick bar moved under the title, Hold joined it, Print went to the footer (btnPrint, Part A's
--      button look), no warnings strip — layout only, no rule needed here. */
--
-- /* 1. the bar: the theme's soft brand tint (item 1.1); the selector box stays a white card on it */
-- MenuWindow QToolBar { background-color: {{primary.soft}}; border-bottom: 1px solid {{primary.soft.border}}; }
-- /* the module columns on the tint: hover a lighter tint, the open one white (primary.soft would vanish into the bar);
--    the key under the name sits on the bar's own tint (v57: transparent, no white chip) */
-- MenuWindow QFrame#moduleKeyBox:hover { background-color: {{primary.softer}}; }
-- MenuWindow QFrame#moduleKeyBox[nexTone="open"] { background-color: {{surface}}; }
-- MenuWindow QLabel#moduleKeyHint { background-color: transparent; }
--
-- /* 2. Company | Branch | Acc. Year | User — one box, rounded only at its two outer ends (item 1.3). The user segment: a
--       divider before it like Branch / Year, flat, its hover / open / focus light kept inside the box's right-hand corners */
-- MenuWindow QFrame#frameRightSelectors QFrame#userBox {
--     background: transparent;
--     border: none;
--     border-left: 1px solid {{border}};
--     border-radius: 0px;
--     border-top-right-radius: 9px;
--     border-bottom-right-radius: 9px;
-- }
-- MenuWindow QFrame#frameRightSelectors QFrame#userBox:hover { background: {{surface.alt}}; }
-- MenuWindow QFrame#frameRightSelectors QFrame#userBox:focus { background: {{primary.softer}}; }
-- MenuWindow QFrame#frameRightSelectors QFrame#userBox[nexTone="open"] { background: {{surface.alt}}; }
--
-- /* 3. Transport popup (purchase_parts.cpp; Purchase Entry / GRN / PO / Return): the fields as high as the bill's header
--       fields — 27 px, not 38 (item 2.6): 19 px content + 3 px padding + the border, where v51 had 26 + 5 + border.
--       (min-height 0 is not "no minimum" here: the fields came out 17 px and cut the text.) */
-- QDialog#PurchaseTransportDialog QLineEdit,
-- QDialog#PurchaseTransportDialog QComboBox { min-height: 19px; padding-top: 3px; padding-bottom: 3px; }
--
-- /* ═══ v53 (2026-11-04): Purchase Return v2 (menu 25), plan-po-return-mainwindow-2026-11-04 PR-1 … PR-10, NexERP main (uncommitted on 11-04) — from share/theme/block-purchase-return-v2-1104.qss ═══ */
-- /* ── Purchase Return v2 (menu 25), plan-po-return-mainwindow-2026-11-04 PR-1 … PR-10, published in seed-template-v53 (2026-11-04) ──
--    For the next seed template, after the v45 "Purchase Return" block (which stays: title, pill, captions, strips).
--    The screen is purchase_return_entry.ui now: no QScrollArea / returnBody, the legend left the screen (the ? icon opens
--    QDialog#PurchaseReturnOutcomesDialog), the From bill / Batches / Print / Supplier dues push buttons became quick icons,
--    and Bill is a picker field (QLineEdit#txtBill) with Bill value beside it. Nothing here is in code. */
-- /* the quick bar (PR-6), as Purchase Entry v2's */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseReturnEntry QFrame#frameQuick QToolButton */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseReturnEntry QFrame#frameQuick QToolButton:hover */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseReturnEntry QFrame#frameQuick QToolButton:disabled */
-- QDialog#PurchaseReturnEntry QFrame#frameQuick QToolButton#btnQuickOutcomes { color: {{text}}; font-size: 14px; font-weight: bold; }
-- /* THE HEADER / THE ROWS rules (the .ui names them; the v45 block styled QFrame#sectionRule) */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseReturnEntry QFrame#ruleHeader | QDialog#PurchaseReturnEntry QFrame#ruleRows */
-- /* Bill is a picker field: it reads like a field, not like a greyed read-only one; greyed once the return keeps its bill */
-- QDialog#PurchaseReturnEntry QLineEdit#txtBill:read-only { background: {{surface}}; color: {{text}}; }
-- QDialog#PurchaseReturnEntry QLineEdit#txtBill:read-only:focus { border: 1px solid {{primary}}; }
-- QDialog#PurchaseReturnEntry QLineEdit#txtBill:read-only:disabled { background: {{surface.alt}}; color: {{text.muted}}; }
-- /* the one button row sits in the page now, under a rule */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseReturnEntry QWidget#frameButtons */
--
-- /* the bill picker (PR-10, mockup popup 6): QDialog#PurchaseReturnBillPicker — title, the muted lines (sub-title, the
--    count, the lines caption, the keys line), the captions, the two grids (their look stays the theme's own grid look) */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseReturnBillPicker */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseReturnBillPicker QLabel#lblPickerTitle */
-- QDialog#PurchaseReturnBillPicker QLabel[nexRole="dlgMuted"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#PurchaseReturnBillPicker QLabel[cap="true"] { color: {{text.muted}}; }
-- QDialog#PurchaseReturnBillPicker QLineEdit#txtSearch { min-height: 26px; }
-- QDialog#PurchaseReturnBillPicker QLineEdit#txtSearch:focus { border: 1px solid {{primary}}; }
-- QDialog#PurchaseReturnBillPicker QCheckBox { color: {{text}}; spacing: 6px; }
--
-- /* the four outcomes (PR-1, mockup popup 7) — the legend's look, in its popup */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseReturnOutcomesDialog */
-- QDialog#PurchaseReturnOutcomesDialog QLabel#lblOutcomesTitle { color: {{text}}; font-size: 18px; font-weight: bold; }
-- QDialog#PurchaseReturnOutcomesDialog QFrame#outcomeLegend { border: 1px solid {{border}}; background: {{border}}; }
-- QDialog#PurchaseReturnOutcomesDialog QFrame#outcomeLegend QLabel { padding: 5px 8px; background: {{surface}}; color: {{text}}; }
-- QDialog#PurchaseReturnOutcomesDialog QFrame#outcomeLegend QLabel[nexRole="legendHead"] { background: {{surface.alt}}; font-weight: bold; }
-- QDialog#PurchaseReturnOutcomesDialog QFrame#outcomeLegend QLabel[nexRole="legendName"] { font-weight: bold; }
-- /* ═══ v54 (2026-11-05): GRN rework (menu 196) phases 3–8 — plan-grn-rework-2026-11-04, NexERP main (uncommitted on 11-05) — from share/theme/block-grn-rework-1105.qss ═══ */
-- /* ── GRN (menu 196): the created / modified line beside the title (#14), the quick bar under it (#6, Purchase Entry's look),
--       the AMENDING pill (#15). The other GRN rules are v53's (the pill tones draft / posted / part / billed / cancelled). ── */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#GrnEntry QLabel#lblAudit */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#GrnEntry QFrame#frameQuick QToolButton */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#GrnEntry QFrame#frameQuick QToolButton:hover */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#GrnEntry QFrame#frameQuick QToolButton:disabled */
-- QDialog#GrnEntry QLabel#lblStatus[nexTone="amending"] { color: {{danger}}; background: {{warning.bg}}; }
-- /* ═══ v55 (2026-11-06): Cost Price – Bulk Change (menu 298) — plan schema/stock/plan-cost-price-bulk-change-2026-11-05,
--        mockup bulk_cost_change_mockup.png; NexERP main src/modules/inventory/stock/costbulk (uncommitted on 11-06) — from
--        share/theme/block-cost-bulk-1105.qss ═══ */
--
-- /* ── The grid's painted colours (CostBulkGrid qproperties — the code holds none; an unset one falls back to the
--       table's own colours: rate.above / rate.below for up / down and red, the palette for the rest). ── */
-- CostBulkGrid {
--     qproperty-toneDanger: {{danger}};
--     qproperty-toneAmber: {{warning}};
--     qproperty-toneMuted: {{text.muted}};
--     qproperty-toneUp: {{rate.above}};
--     qproperty-toneDown: {{rate.below}};
--     qproperty-toneProfitPct: #6D28D9;
--     qproperty-toneProfitRs: {{info}};
--     qproperty-boxInputBg: {{success.bg}};
--     qproperty-boxInputBorder: {{success}};
--     qproperty-boxMrpBg: {{info.bg}};
--     qproperty-boxMrpBorder: {{info}};
--     qproperty-boxFollowBg: #F5F3FF;
--     qproperty-boxFollowBorder: #8B5CF6;
--     qproperty-boxDangerBg: {{danger.bg}};
--     qproperty-boxDangerBorder: {{danger}};
--     qproperty-boxAmberBg: {{warning.bg}};
--     qproperty-boxAmberBorder: {{warning}};
--     qproperty-boxTypeBorder: {{warning}};
--     qproperty-boxTypedBorder: {{primary}};
--     qproperty-chipTypeFg: {{on.primary}};
--     qproperty-chipTypeBg: {{warning}};
--     qproperty-chipTypedFg: {{on.primary}};
--     qproperty-chipTypedBg: {{primary}};
--     qproperty-chipTagFg: {{on.primary}};
--     qproperty-chipTagBg: {{success}};
--     qproperty-chipFollowFg: #6D28D9;
--     qproperty-chipAllBrFg: {{danger}};
--     qproperty-chipAllBrBg: {{danger.bg}};
--     qproperty-chipScheduledFg: {{warning}};
--     qproperty-chipScheduledBg: {{warning.bg}};
--     qproperty-chipAllCoFg: {{info}};
--     qproperty-chipAllCoBg: {{info.bg}};
--     qproperty-rulePctFg: #6D28D9;
--     qproperty-rulePctBg: #F1EAFD;
--     qproperty-ruleRsFg: {{info}};
--     qproperty-ruleRsBg: {{info.bg}};
--     qproperty-ruleUserFg: {{text.muted}};
--     qproperty-ruleUserBg: {{surface.alt}};
--     qproperty-bandRuleFg: {{danger}};
--     qproperty-bandRuleBg: {{danger.bg}};
--     qproperty-strongWeight: 600;
--     qproperty-chipFontPx: 10;
-- }
-- QDialog#CostBulkEntry NexTable#tblRows { qproperty-rowHeight: 26; }
--
-- /* ── The screen (cost_bulk_entry.ui) ── */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#CostBulkEntry */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#CostBulkEntry QLabel#lblFormTitle */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#CostBulkEntry QLabel#lblSubtitle */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#CostBulkEntry QLabel#lblChangedChip */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#CostBulkEntry QLabel#lblRedChip */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#CostBulkEntry QLabel#lblFilterCap */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#CostBulkEntry QLabel#lblFilterSummary */
-- QDialog#CostBulkEntry QLabel#lblRuleNote { font-size: 12px; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#CostBulkEntry QFrame#frameButtons */   /* v56: no frame above the buttons */
--
-- /* ── The popups (cost_bulk_dialogs.cpp): Ctrl+F Filter, Items left out, F4 Set rule, Ctrl+R Change cost ── */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#CostBulkFilterDialog | QDialog#CostBulkLeftOutDialog | QDialog#CostBulkSetRuleDialog | QDialog#CostBulkChangeCostDialog */
-- QDialog#CostBulkFilterDialog QLabel[nexRole="sectionCap"], QDialog#CostBulkSetRuleDialog QLabel[nexRole="sectionCap"],
-- QDialog#CostBulkChangeCostDialog QLabel[nexRole="sectionCap"] { color: {{primary}}; font-weight: bold; font-size: 12px; letter-spacing: 0.5px; padding-top: 4px; }
-- QDialog#CostBulkFilterDialog QLabel#lblFilterFixed { background: {{danger.bg}}; color: {{danger}}; font-weight: 600; padding: 6px 12px; border-radius: 4px; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#CostBulkLeftOutDialog QLabel#lblLeftOutHead */
-- QDialog#CostBulkSetRuleDialog QLabel#lblRuleNote { background: #F5F3FF; color: #6D28D9; padding: 10px 12px; border-radius: 6px; }
-- QDialog#CostBulkSetRuleDialog QPushButton:checkable { padding: 6px 18px; }
-- QDialog#CostBulkSetRuleDialog QPushButton:checked,
-- QDialog#CostBulkChangeCostDialog QPushButton#btnChangePct:checked,
-- QDialog#CostBulkChangeCostDialog QPushButton#btnChangeRs:checked { background: {{primary}}; color: {{on.primary}}; border-color: {{primary}}; }
-- QDialog#CostBulkChangeCostDialog QLineEdit#txtChangeBy { font-size: 14px; padding: 4px 8px; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#CostBulkChangeCostDialog QLabel#lblChangeSummary */
--
-- /* ═══ v56 (2026-11-06): Shortage Receipt rework (menu 195) — plan-shortage-receipt-rework-2026-11-06, NexERP main (uncommitted on 11-06) — from share/theme/block-shortage-receipt-rework-1106.qss ═══ */
-- /* ── Shortage Receipt (menu 195): the created / modified line beside the title (#10) and the quick bar under it (#12), GRN's /
--       Purchase Entry's look. The other Shortage Receipt rules are v47's (title, pill tones). v47's #warnStrip rules matched
--       nothing after the rework (the screen has no warn strip since #11) and are deleted in v56. ── */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#ShortageReceiptEntry QLabel#lblAudit */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#ShortageReceiptEntry QFrame#frameQuick QToolButton */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#ShortageReceiptEntry QFrame#frameQuick QToolButton:hover */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#ShortageReceiptEntry QFrame#frameQuick QToolButton:disabled */
--
-- /* ═══ v56 (2026-11-06): Cost Price – Bulk Change (menu 298) follow-ups — from share/theme/block-cost-bulk-1106.qss, made IN
--        PLACE in the v55 block above: the "TODAY'S RATE ONLY" band (frameFacts / factChip / lblFactsNote), the Rule / Rounding /
--        Child units cards and lblKeys are gone from the form, so their rules are deleted; frameButtons has no frame or top
--        line. The grid no longer paints a box or a pill inside a cell (green ▲ / red ▼, a pencil for By User): its box*, chip*,
--        rule* and toneProfit* qproperties stay — menu 244's card paints with them. Also deleted: v47's #warnStrip rules for
--        ShortageReceiptEntry (the page has no warn strip since the 11-06 rework). ═══ */
--
-- /* ═══ v57 (2026-11-06): main window — made IN PLACE above (user's list of 11-06): the Alt+N key under each module name
--        has no chip behind it (QLabel#moduleKeyHint transparent, in v51's block and v52's override); the user menu panel
--        reads like the forms — its items 13 px (were 14), the "?" key and the version in the app font (Inter), not
--        monospace. ═══ */
--
-- /* ═══ v58 (2026-11-07): v57 + this block (was the draft block-qty-rates-1106.qss).
--        Qty-wise Prices + Cost + Card Rate, one form (menu 244) — plan inventory/plan-qty-price-card-rate-one-form.md §5,
--        mockup inventory/qty_price_card_rate_one_form_ui_mockup.png; NexERP main
--        src/modules/inventory/master/item_qty_price (item_qty_price_entry.ui, item_qty_price_card.cpp) and the shared
--        src/modules/inventory/stock/sellingprice/recent_inward_panel.cpp.
--
--        REV 2 (2026-11-06 evening) — the user's 12 points (addendum-3 §3, the line-wise layout):
--          - the "Applies to" / "When" panel, the preview card, the Tracked-as / rights pills and every key-hint label
--            (lblCardKey, lblSlabsKey, lblSlabsHint, lblKeys, the inward bar's lblInwardKey) are gone from the screen,
--            so their rules are taken out of this block;
--          - the v57 rules for QLabel#lblScopeHeading, QLabel#lblWhenHeading, QFrame#ruleScope, QFrame#ruleWhen,
--            QFrame#framePreview and its QLabel#lblPreview were deleted in place in v58 (dead widgets);
--          - the card band is a QtyCardGrid (a CostBulkGrid subclass) painted like menu 298: no box and no pill in a cell,
--            ▲ / ▼ / the pencil at the left — CostBulkGrid's qproperties (v55 block) still give every colour;
--            one row per line now (no "was …" second line), so its row height is 298's;
--          - lblCardNote is the item card's profit line now (rich text; its green / red are the theme's rate.above /
--            rate.below, which the code reads from nexTableTheme).
--        The two grids (tblCard, tblQtyPrices) take their painted colours from the v55 CostBulkGrid block. Only sizes
--        and the page's own labels are new here. The rules below REPLACE v55's blue section headings on this screen
--        with the mockup's {{primary}}. ═══ */
--
-- /* ── Title: no left padding (point 1). v57 gives it "padding:5px" — this keeps the other three sides ── */
--
-- /* ── Section headings: the mockup's colour, one rule for the three left ── */
-- QDialog#ItemQtyPriceEntry QFrame#ruleCard { color: {{border}}; }
--
-- /* ── Title chips: what this Save changes / what is wrong ── */
-- QDialog#ItemQtyPriceEntry QLabel#lblChangedChip { background: {{warning.bg}}; color: {{warning}}; font-weight: bold; font-size: 11px; padding: 3px 12px; border-radius: 10px; }
-- QDialog#ItemQtyPriceEntry QLabel#lblRedChip { background: {{danger.bg}}; color: {{danger}}; font-weight: bold; font-size: 11px; padding: 3px 12px; border-radius: 10px; }
--
-- /* ── The card band (QtyCardGrid): menu 298's row height; the small grey side note after a child unit,
--       "↳ DZ (12)" — its colour is CostBulkGrid's toneMuted, its size this property (point 6.1) ── */
-- QDialog#ItemQtyPriceEntry QtyCardGrid#tblCard { qproperty-rowHeight: 26; qproperty-sideFontPx: 10; }
-- QDialog#ItemQtyPriceEntry CostBulkGrid#tblQtyPrices { qproperty-rowHeight: 28; }
--
-- /* ── The profit line under the card (point 7): the item card's line, normal text colour ── */
-- QDialog#ItemQtyPriceEntry QLabel#lblCardNote { color: {{text}}; padding: 2px 0px; }
--
-- /* ── Recent inward (RecentInwardPanel, Collapsible — menu 244 only; Quick Rate keeps its v33 qr* names) ── */
--
-- /* ── Footer: the buttons on a band (no key hint any more — F1 lists the keys) ── */
-- QDialog#ItemQtyPriceEntry QFrame#frameButtons { background: {{surface.alt}}; border-top: 1px solid {{border}}; }
--
-- /* ═══ v59 (2026-11-07): v58 + this block (was the draft block-crud-master-keys-1107.qss), placed after v58's
--        "MASTER LIST ACTION BUTTON" rules (later rules win). Design A chosen by the user (Q4).
--        Master lists (NexCrudMasterPage, 48 master menus + the Ship-To list): each action button's key in small grey
--        text under its name, inside the button, no background — the main window's QLabel#moduleKeyHint look (v57).
--        Plan admin/plan-crud-master-page-keys-2026-11-07.md §6, mockup admin/crud_master_keys_ui_mockup.png (design A).
--
--    Code that goes with it (no colours, fonts or stylesheets in code):
--    - NexCrudMasterPage::addActionButton, keys shown (the masters' default):
--        · the QToolButton[nexRole="masterActionButton"] shows the action's NAME only ("Add"; today "Add\nCtrl+N · Alt+C");
--        · it gets nexKeyHint="on" when its action has a key, nexKeyHint="none" when it has none (Copy, Clone, Set default,
--          Copy grants) so every button on the row is the same height;
--        · a key button gets a child QLabel#crudKeyHint ("Ctrl+N · Alt+C", "F2 · Alt+A", "Alt+X" …) laid out at its bottom
--          centre, Qt::WA_TransparentForMouseEvents (a click on it is the button's). The label is disabled with its button.
--    - setActionKeysShown(false) (the transaction lists, user 2026-11-04): no QLabel#crudKeyHint and no nexKeyHint property,
--      so v58's rules apply unchanged; the keys stay in each tooltip.
--    - Nothing else changes: the per-action colours (nexAction="add" / "edit" / "delete" …), hover, pressed and disabled
--      rules above still paint the pill; the label is transparent, so they show through it. ═══ */
--
-- /* 1. room for the key line inside the pill: the icon + name row is drawn in the top part, the key sits in the
--       bottom padding. Measured offscreen by qt-screen 2026-11-07 with v58 + this block: 44 px high, the same as
--       v58's two-line caption, so the toolbar row does not grow. */
-- QToolButton[nexRole="masterActionButton"][nexKeyHint="on"] {
--     padding: 5px 12px 16px 12px;
-- }
--
-- /* 2. a button with no key on a row of key buttons: the same height, its name in the middle */
-- QToolButton[nexRole="masterActionButton"][nexKeyHint="none"] {
--     padding: 10px 12px 11px 12px;
-- }
--
-- /* 3. the key: small grey text, no chip (QLabel#moduleKeyHint, v57) */
-- QToolButton[nexRole="masterActionButton"] QLabel#crudKeyHint {
--     color: {{text.muted}};
--     background: transparent;
--     border: none;
--     font-size: 9px;
--     font-weight: 600;
--     padding: 0px;
--     margin: 0px;
--     min-height: 12px;
--     max-height: 12px;
-- }
--
-- /* 4. greyed with its button (no row selected, no right, the row's own rule) — paler than the name's #9CA3AF */
-- QToolButton[nexRole="masterActionButton"] QLabel#crudKeyHint:disabled {
--     color: #C4C8CE;
-- }
--
-- /* 5. (qt-screen 2026-11-07) the whole pill greys with no row / no right, as the mockup's "NO ROW SELECTED" strip.
--       In v58 the per-action colours (nexAction="edit" / "delete" / "history" …) come AFTER its :disabled rule and
--       have the same weight, so a greyed Edit / Delete / History kept its colours and only its icon went grey.
--       The extra nexKeyHint attribute outranks them. Masters only: a transaction list has no nexKeyHint and keeps
--       v58's look (user Q5 = a). Same colours as v58's :disabled. */
-- QToolButton[nexRole="masterActionButton"][nexKeyHint="on"]:disabled,
-- QToolButton[nexRole="masterActionButton"][nexKeyHint="none"]:disabled {
--     background-color: #F5F5F5;
--     color: #9CA3AF;
--     border: 1px solid {{border}};
-- }
--
-- /* ═══ v60 (2026-11-07): Item Entry (menu 29) Task 1 — was the draft block-item-entry-1107.qss, placed right AFTER v59's
--        "ItemEntry: per-widget (item_entry.ui)" rules (later rules win). 
--        Item Entry (Qt, menu 29), Task 1 — plan inventory/plan-item-entry-qt-2026-11-07.md + addendum-1 (A2),
--        mockup inventory/item_entry_qt_ui_mockup.png ("The same card with Unit Conversion hidden").
--
--    What the code does (no colours, fonts or stylesheets in code):
--    - QLabel#lblUnitSummary (item_entry.ui, inside vboxUnitSection under the Unit Conversion grid) is shown ONLY while
--      the widget config hides the Unit Conversion section and the item has a unit row. Its text is set in code:
--        "Unit: PCS (from the template) · Alt+U shows the units"   (a new item whose rows came from the template)
--        "Units: BOX, PCS · Alt+U shows the units"                  (an edit card / a copied item)
--    - Nothing else on the card needs a new rule:
--        · the picked cells (Uom, Profit Type, R.Off on Pricing; Unit, Type on Reorder) paint their ▾ with the grid's
--          palette PlaceholderText (HighlightedText on the selected cell), as Uom always has;
--        · the Profit cell's "₹ " / " %" is text, in the cell's own colour;
--        · the moved purchase-field labels carry class="fieldLabel" like their neighbours, and lblItemCode too.
--
--    Previewed offscreen by qt-screen 2026-11-07 (v59 + this block, Acme Foods tokens, ThemeManager::preview): a full-width
--    light band with grey text between Basic Information and the Pricing tabs, as on the mockup. Without this block the
--    line shows as plain label text (readable, just not banded). ═══ */
--
-- /* The muted strip that stands where the hidden Unit Conversion section was (mockup: a light grey band, grey text). */
-- QDialog#ItemEntry QLabel#lblUnitSummary {
--     color: {{text.muted}};
--     background: {{surface.alt}};
--     border: 1px solid {{border}};
--     border-radius: 4px;
--     padding: 5px 10px;
-- }
--
-- /* ═══ v60 (2026-11-07): Qty-wise Prices (menu 244) Task 3 — was the draft block-qty-rates-1107.qss, placed right AFTER v59's
--        "Qty-wise Prices + Cost + Card Rate" block (the one that ends with QFrame#frameButtons; later rules win).
--        
--        Qty-wise Prices (Qt, menu 244), Task 3 — plan inventory/plan-qty-price-card-rate-one-form-addendum-4.md
--        (D28–D34) + the answers in …-addendum-5.md, mockup inventory/qty_price_task3_ui_mockup.png.
--        Code: NexERP main src/modules/inventory/master/item_qty_price/ and the shared
--        src/modules/inventory/stock/sellingprice/recent_inward_panel.cpp.
--
--    What changed on the screen (no colours, fonts or stylesheets in code or .ui):
--    - point 1 (D34): the title's left gap is QLabel's own indent (a stylesheet padding gives the label a frame, then
--      QLabel indents by half an "x", ~7 px) — fixed here with qproperty-indent: 0, no .ui change;
--    - point 10.1: the four section headings take item entry's lblUnitConversionHeading colour. That label is
--      #2563EB in v59 (:1321 / :1324); {{info}} is #2563EB in all three themes (BLUE, MAROON, YELLOW). Bold and the
--      letter-spacing stay (the colour was asked for);
--    - point 3 (D31): Recent inward has its own heading row (wgtInwardHeading / lblInwardHeading / ruleInward), under
--      the slab grid, like the other three; the panel is always open, 5 rows high (RecentInwardPanel::setPinnedRows).
--      Its collapsible bar is GONE from the code (no user left);
--    - point 8: the new footer button QPushButton#btnItemCard ("Item card · Alt+I") is a plain button like Clear /
--      Close — no rule needed.
--
--    DELETED in v60 (dead in v59):
--      :1303      QDialog#ItemQtyPriceEntry QLabel#lblFormTitle { font:25px; font-weight:bold; padding:5px; }
--                 (the duplicate; v59 :4045 already won for the padding — KEEP its font / bold by moving them into the
--                  lblFormTitle rule below if :1303 is deleted: the rule below repeats them)
--      :1307-1308 QLabel#lblItemHeading, QLabel#lblSlabsHeading { color:#2563EB; … }  (the 2026-10-22 headings)
--      :4048-4050 the {{primary}} headings rule (replaced by the {{info}} rule below)
--      :4066-4070 QFrame#wgtInwardBar, QFrame#wgtInwardBar QLabel, QToolButton#btnInwardToggle,
--                 QLabel#lblInwardSummary, QLabel#lblInwardSide (the collapsible bar — the widgets no longer exist)
--      (:4071 QLabel#lblInwardNote stays; it is restated below with a transparent background, because in the pinned
--       panel the note now sits INSIDE the empty table.)
--    ═══ */
--
-- /* ── Title flush left (point 1, D34): no left padding AND no automatic indent ── */
-- QDialog#ItemQtyPriceEntry QLabel#lblFormTitle {
--     font: 25px;
--     font-weight: bold;
--     padding: 5px 5px 5px 0px;
--     qproperty-indent: 0;
-- }
--
-- /* ── Section headings in item entry's heading colour (point 10.1); the new Recent inward heading too ── */
-- QDialog#ItemQtyPriceEntry QLabel#lblItemHeading,
-- QDialog#ItemQtyPriceEntry QLabel#lblCardHeading,
-- QDialog#ItemQtyPriceEntry QLabel#lblSlabsHeading,
-- QDialog#ItemQtyPriceEntry QLabel#lblInwardHeading { color: {{info}}; font-weight: bold; letter-spacing: 0.3px; }
-- QDialog#ItemQtyPriceEntry QFrame#ruleInward { color: {{border}}; }
--
-- /* ── Recent inward, pinned (point 3): the table always 5 rows high; "No inward of this item yet" is drawn over the
--       empty table's middle, so it must not paint a box of its own ── */
-- QDialog#ItemQtyPriceEntry QLabel#lblInwardNote { color: {{text.muted}}; font-size: 11px; background: transparent; }
--
-- /* ═══ v60 (2026-11-07): Cost Price – Bulk Change (menu 298) Task 4 — was the draft block-cost-bulk-1107.qss, placed right AFTER v59's
--        "The popups (cost_bulk_dialogs.cpp): Ctrl+F Filter, Items left out, F4 Set rule, Ctrl+R Change cost" rules
--        (later rules win). 
--        Cost Price – Bulk Change (Qt, menu 298), Task 4 — plan schema/stock/plan-cost-price-bulk-change-2026-11-07-task4.md
--        + addendum-1, mockup schema/stock/cost_bulk_task4_ui_mockup.png. Code: NexERP main
--        src/modules/inventory/stock/costbulk/ (cost_bulk_entry.ui / .cpp, cost_bulk_dialogs.cpp).
--
--    What changed on the screen (no colours, fonts or stylesheets in code or .ui):
--    - CB4-2: QLabel#lblEnterHint is gone from cost_bulk_entry.ui.
--      DELETED in v60 (dead in v59): v59 :3983  QDialog#CostBulkEntry QLabel#lblEnterHint { … }
--    - CB4-3: hboxFilters has 5 px top and bottom in the .ui (a layout margin; nothing for the theme).
--    - CB4-1: the new popup "Save with warnings?" (CostBulkSaveWarningsDialog, a plain QDialog). Its objectNames:
--        QDialog#dlgCostBulkSaveWarnings
--          QLabel#lblSaveWarnTitle    (nexRole dlgTitle)  "Save with warnings?"
--          QLabel#lblSaveWarnNothing                     "Nothing is saved yet."
--          QLabel#lblSaveWarnCounts   (nexRole dlgMuted)  "1 price below the new cost  ·  1 By User unit with its old prices"
--          QTableWidget#tblSaveWarnings                  Line · Item · Unit · Warning — the Warning words are painted in
--                                                        the screen grid's amber (CostBulkGrid qproperty toneAmber, v55)
--          QLabel#lblSaveWarnNoRight                     only without the override right
--          QPushButton#btnSaveWarnBack                   Go back (focus)
--          QPushButton#btnSaveWarnSave (nexRole primary) Save anyway
--      Without these rules the popup still reads right (the generic dlgTitle / dlgMuted / primary-button rules apply);
--      the rules below only give it the other 298 popups' surface and the mockup's emphasis.
--    - The strip at the left of the buttons now shows refusals only (no rule change: the strip is NexWarningStrip's own).
--    ═══ */
--
-- /* ── The "Save with warnings?" popup (CB4-1): the 298 popups' surface; a bold black title; muted counts ── */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#dlgCostBulkSaveWarnings */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#dlgCostBulkSaveWarnings QLabel#lblSaveWarnTitle */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#dlgCostBulkSaveWarnings QLabel#lblSaveWarnNothing */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#dlgCostBulkSaveWarnings QLabel#lblSaveWarnCounts */
-- QDialog#dlgCostBulkSaveWarnings QLabel#lblSaveWarnNoRight { background: {{danger.bg}}; color: {{danger}}; padding: 6px 10px; border-radius: 4px; }
-- QDialog#dlgCostBulkSaveWarnings QPushButton#btnSaveWarnBack,
-- QDialog#dlgCostBulkSaveWarnings QPushButton#btnSaveWarnSave { padding: 6px 24px; }
-- QDialog#dlgCostBulkSaveWarnings QPushButton#btnSaveWarnBack:focus { border: 2px solid {{primary}}; }
--
-- /* ═══ v62 (2026-11-11): Sales Order Management (menu 299) — the order desk, mockup v5
--        (share/sales/sales_order_management_ui_mockup_v5.png). Was the draft block-sales-order-desk-1110.qss (qt-screen,
--        2026-11-10 / 11-11), placed at the END of the template. Its section 7 (the Sales Order entry's DELIVERY HOLD
--        chip) is in the QDialog#SaleOrderEntry block, v62 part a.
--        Selectors: QDialog#SaleOrderDeskEntry (the screen), SaleOrderDeskGrid (the order list: its painted cells take
--        the qproperties below — painted cells cannot take QSS), SaleOrderDeskBeats (the beats tree), and the popups
--        QDialog[nexRole="soDeskPopup"] (#SoDeskHoldDialog / #SoDeskQuickDialog / #SoDeskCancelDialog / #SoDeskConvertDialog /
--        #SoDeskMergeDialog / #SoDeskNotOrderedDialog).
--        Colours: tokens wherever one fits; the mockup's teal (FRESH), violet (DELIVERY HOLD) and the ticked row's pale yellow
--        have no token and are written as literals here, the way block-cost-bulk-1105 writes its violet.
--        Section 8 restyles the shared History · Ctrl+H dialog (TxnHistoryDialog) in its two-tab mode only: QTabWidget
--        #tabsHistory exists only there (src/shared/ui/txn/txn_history_dialog.cpp). ═══ */
--
-- /* 1. the page + the title band: title, company · branch · year · as of <time>, the pill on the right */
-- QDialog#SaleOrderDeskEntry,
-- QWidget QDialog#SaleOrderDeskEntry { background-color: {{surface}}; }
-- QDialog#SaleOrderDeskEntry QLabel#lblFormTitle { font-size: 20px; font-weight: bold; color: {{text}}; padding: 0px; }
-- QDialog#SaleOrderDeskEntry QLabel#lblSubtitle { color: {{text.muted}}; font-size: 12px; padding: 0px; }
-- QDialog#SaleOrderDeskEntry QLabel#lblPill { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px;
--     color: {{primary}}; background: {{primary.soft}}; }
--
-- /* 2. BEATS (city › area): the heading in the brand colour, the mono "city › area", the tree, the TOTAL box */
-- QDialog#SaleOrderDeskEntry QLabel#lblBeatsHead { color: {{primary}}; font-weight: bold; font-size: 12px; }
-- QDialog#SaleOrderDeskEntry QLabel#lblBeatsSub { color: {{text.muted}}; font-family: monospace; font-size: 10px; }
-- QDialog#SaleOrderDeskEntry SaleOrderDeskBeats#treeBeats { background: {{surface}}; border: 1px solid {{border}};
--     qproperty-cityRowBg: {{surface.alt}}; qproperty-cityWeight: 700; }
-- QDialog#SaleOrderDeskEntry SaleOrderDeskBeats#treeBeats::item { height: 26px; }
-- QDialog#SaleOrderDeskEntry SaleOrderDeskBeats#treeBeats::item:selected { background: {{table.selected}}; color: {{table.selected.fg}}; }
-- QDialog#SaleOrderDeskEntry SaleOrderDeskBeats#treeBeats QHeaderView::section { background: {{table.header.bg}};
--     color: {{text}}; font-weight: bold; border: none; border-bottom: 1px solid {{border}}; padding: 4px 8px; }
-- QDialog#SaleOrderDeskEntry QFrame#frameBeatTotal { background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 4px; }
-- QDialog#SaleOrderDeskEntry QFrame#frameBeatTotal QLabel#lblBeatTotalCap { color: {{text.muted}}; font-weight: bold; font-size: 11px; }
-- QDialog#SaleOrderDeskEntry QFrame#frameBeatTotal QLabel#lblBeatTotalOrders,
-- QDialog#SaleOrderDeskEntry QFrame#frameBeatTotal QLabel#lblBeatTotalTon { color: {{text}}; font-weight: bold; }
-- QDialog#SaleOrderDeskEntry QLabel#lblBeatsHint { color: {{text.muted}}; font-size: 11px; }
--
-- /* 3. the filter strip and the customer strip: grey boxes, small grey capitals over the values */
-- QDialog#SaleOrderDeskEntry QFrame#frameFilters,
-- QDialog#SaleOrderDeskEntry QFrame#frameCustomer,
-- QDialog#SaleOrderDeskEntry QFrame#frameTotals { background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#SaleOrderDeskEntry QFrame#frameFilters QLabel,
-- QDialog#SaleOrderDeskEntry QFrame#frameCustomer QLabel,
-- QDialog#SaleOrderDeskEntry QFrame#frameTotals QLabel { background: transparent; }
-- QDialog#SaleOrderDeskEntry QLabel[nexRole="deskCaption"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#SaleOrderDeskEntry QLabel[nexRole="deskValue"] { color: {{text}}; font-weight: bold; }
-- QDialog#SaleOrderDeskEntry QLabel[nexRole="deskValue"][nexTone="danger"] { color: {{danger}}; }
-- QDialog#SaleOrderDeskEntry QLabel[nexRole="deskValue"][nexTone="warning"] { color: {{warning}}; }
-- /*    without the Receipt right the Credit cell is the CREDIT LIMIT / BILL LIMIT chip (mockup badge 14) */
-- QDialog#SaleOrderDeskEntry QLabel[nexRole="deskValue"][nexTone="dangerChip"] { color: {{on.primary}}; background: {{danger}};
--     border-radius: 9px; padding: 1px 10px; font-size: 10px; }
-- QDialog#SaleOrderDeskEntry QFrame#frameFilters SoDeskItemCombo#txtItem,
-- QDialog#SaleOrderDeskEntry QFrame#frameFilters QLineEdit#txtSearch { min-width: 190px; }
--
-- /* 4. the order list (SaleOrderDeskGrid): its painted colours, mockup callouts 4 · 5 · 6 */
-- QDialog#SaleOrderDeskEntry SaleOrderDeskGrid#tblOrders {
--     qproperty-rowHeight: 26;
--     qproperty-chipFreshFg: #0F766E;      qproperty-chipFreshBg: #DCF3F0;
--     qproperty-chipPartFg: {{warning}};   qproperty-chipPartBg: {{warning.bg}};
--     qproperty-chipHoldFg: #6D28D9;       qproperty-chipHoldBg: #EDE9FE;
--     qproperty-chipCreditFg: {{on.primary}}; qproperty-chipCreditBg: {{danger}};
--     qproperty-chipBillFg: {{on.primary}};   qproperty-chipBillBg: #B45309;
--     qproperty-starColor: #B45309;
--     qproperty-holdBarColor: #6D28D9;
--     qproperty-pencilColor: {{info}};
--     qproperty-packedColor: {{success}};
--     qproperty-pendingColor: #B45309;
--     qproperty-daysOverColor: {{danger}};
--     qproperty-heldTextColor: {{text.muted}};
--     qproperty-tickedRowBg: #FFFBEB;
--     qproperty-chipFontPx: 10;
--     qproperty-strongWeight: 600;
-- }
-- /*    the ✓ boxes (the list's and the beats'): the mockup's — a plain box, filled in the brand colour when ticked */
-- QDialog#SaleOrderDeskEntry SaleOrderDeskGrid#tblOrders::indicator,
-- QDialog#SaleOrderDeskEntry SaleOrderDeskBeats#treeBeats::indicator { width: 13px; height: 13px; border: 1px solid #CBD5E1;
--     border-radius: 2px; background: {{surface}}; }
-- QDialog#SaleOrderDeskEntry SaleOrderDeskGrid#tblOrders::indicator:checked,
-- QDialog#SaleOrderDeskEntry SaleOrderDeskBeats#treeBeats::indicator:checked { background: {{primary}}; border-color: {{primary}};
--     image: url(:/resources/assets/icons/check_white.svg); }
-- QDialog#SaleOrderDeskEntry SaleOrderDeskBeats#treeBeats::indicator:indeterminate { background: {{primary.soft}}; border-color: {{primary}}; }
-- QDialog#SaleOrderDeskEntry QLabel#lblHint { color: {{text.muted}}; font-size: 11px; }
-- QDialog#SaleOrderDeskEntry QLabel#lblHint[nexTone="notice"] { color: {{info}}; }
--
-- /* 5. the totals bar: the whole list on the left, the ticked (else the current row) in the brand colour, the in-stock
--       weight in green (amber when short) */
-- QDialog#SaleOrderDeskEntry QLabel[nexRole="deskTicked"] { color: {{primary}}; font-weight: bold; }
-- QDialog#SaleOrderDeskEntry QLabel[nexRole="deskStock"] { color: {{success}}; font-weight: bold; }
-- QDialog#SaleOrderDeskEntry QLabel[nexRole="deskStock"][nexTone="warning"] { color: {{warning}}; }
-- QDialog#SaleOrderDeskEntry QLabel[nexRole="deskStock"][nexTone="muted"] { color: {{text.muted}}; font-weight: normal; }
-- QDialog#SaleOrderDeskEntry QFrame#lineTotals1,
-- QDialog#SaleOrderDeskEntry QFrame#lineTotals2 { color: {{border}}; }
--
-- /* 6. the popups (they ask; the desk sends): a grey title band, chips for Now → will be */
-- QDialog[nexRole="soDeskPopup"] { background-color: {{surface}}; }
-- QDialog[nexRole="soDeskPopup"] QFrame#framePopupTitle { background: {{surface.alt}}; border-bottom: 1px solid {{border}}; }
-- QDialog[nexRole="soDeskPopup"] QLabel#lblPopupTitle { color: {{text}}; font-weight: bold; font-size: 13px; }
-- QDialog[nexRole="soDeskPopup"] QLabel[nexRole="muted"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog[nexRole="soDeskPopup"] QLabel[nexRole="note"] { color: {{text}}; font-size: 12px; }
-- QDialog[nexRole="soDeskPopup"] QLabel[nexRole="hint"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog[nexRole="soDeskPopup"] QLabel[nexRole="caption"] { color: {{text.muted}}; }
-- QDialog[nexRole="soDeskPopup"] QLabel[nexRole="requiredCaption"] { color: {{text.muted}}; }
-- QDialog[nexRole="soDeskPopup"] QLabel[nexRole="strong"] { color: {{text}}; font-weight: bold; }
-- QDialog[nexRole="soDeskPopup"] QLabel[nexRole="total"] { color: {{primary}}; font-weight: bold; }
-- QDialog[nexRole="soDeskPopup"] QLabel[nexRole="refusals"] { color: {{danger}}; font-size: 12px; }
-- QDialog[nexRole="soDeskPopup"] QLabel[nexTone="warning"] { color: #B45309; }
-- QDialog[nexRole="soDeskPopup"] QLabel#lblPopupError { color: {{danger}}; }
-- QDialog[nexRole="soDeskPopup"] QFrame#popupRule { color: {{border}}; max-height: 1px; }
-- QDialog[nexRole="soDeskPopup"] QLineEdit#txtReason { border: 1px solid {{primary}}; border-radius: 3px; padding: 3px 6px; }
-- QDialog[nexRole="soDeskPopup"] QLabel[nexRole="chip"] { font-size: 10px; font-weight: bold; padding: 2px 10px; border-radius: 9px;
--     color: {{text.muted}}; background: {{surface.alt}}; }
-- QDialog[nexRole="soDeskPopup"] QLabel[nexRole="chip"][nexTone="deliverable"] { color: {{success}}; background: {{success.bg}}; }
-- QDialog[nexRole="soDeskPopup"] QLabel[nexRole="chip"][nexTone="hold"] { color: #6D28D9; background: #EDE9FE; }
-- QDialog[nexRole="soDeskPopup"] QLabel[nexRole="chip"][nexTone="urgent"] { color: #B45309; background: {{warning.bg}}; }
-- QDialog[nexRole="soDeskPopup"] QLabel[nexRole="chip"][nexTone="normal"] { color: {{text.muted}}; background: {{surface.alt}}; }
-- QDialog[nexRole="soDeskPopup"] QLabel[nexRole="chip"][nexTone="credit"] { color: {{on.primary}}; background: {{danger}}; }
-- QDialog[nexRole="soDeskPopup"] QLabel[nexRole="chip"][nexTone="bill"] { color: {{on.primary}}; background: #B45309; }
-- /*    buttons: "Cancel the order" outlined red, "Keep order · Esc" the plain one with the focus ring (mockup) */
-- QDialog[nexRole="soDeskPopup"] QPushButton[nexRole="danger"] { background: {{surface}}; color: {{danger}};
--     border: 1px solid {{danger}}; border-radius: 4px; padding: 6px 18px; }
-- QDialog[nexRole="soDeskPopup"] QPushButton[nexRole="danger"]:disabled { color: {{text.muted}}; border-color: {{border}}; }
-- QDialog[nexRole="soDeskPopup"] QPushButton[nexRole="secondary"]:focus { border: 2px solid {{primary}}; }
-- QDialog#SoDeskNotOrderedDialog NexApiTableView#tblNotOrdered { border: 1px solid {{border}}; }
--
-- /* 8. History · Ctrl+H in its two-tab mode (TxnHistoryDialog, shared; mockup v5 badge 13): "Steps · n" and "Revisions · n" as
--       text tabs, the picked one in the brand colour with an underline. Reaches the Sales Order list's History (menu 11) too.
--       (P6, qt-screen 2026-11-11.) */
-- QDialog#TxnHistoryDialog QTabWidget#tabsHistory::pane { border: none; border-top: 1px solid {{border}}; top: -1px; background: transparent; }
-- QDialog#TxnHistoryDialog QTabWidget#tabsHistory QTabBar::tab { padding: 6px 4px; margin-right: 22px; border: none;
--     border-bottom: 2px solid transparent; background: transparent; color: {{text.muted}}; font-weight: bold; }
-- QDialog#TxnHistoryDialog QTabWidget#tabsHistory QTabBar::tab:selected { color: {{primary}}; border-bottom: 2px solid {{primary}}; }
-- QDialog#TxnHistoryDialog QTabWidget#tabsHistory QTabBar::tab:!selected:hover { color: {{text}}; background: transparent; }
--
-- /* ═══ Item Ledger (menu 301, Reports › Stock Reports) — mockup v2 (share/report/item_ledger_ui_mockup_v2.png) ═══
--    ═══ v63 (2026-11-12): was the draft block-item-ledger-1111.qss (qt-screen, 2026-11-11), at the END of the template.
--    Built in code (src/modules/inventory/report/itemledger/item_ledger_entry.cpp). Selectors:
--      QDialog#ItemLedgerEntry   the screen (title, tabs, the strip + FILTERS line, facts chips, six tiles, the
--                                section heads, the selected-row strip, the tie lines, the footer)
--      ItemLedgerGrid            every grid of the screen: its painted cells take the qproperties below (painted
--                                cells cannot take QSS); [nexRole="ilTotals"] / [nexRole="ilClosing"] = the pinned rows
--      QDialog#ItemLedgerMore    More filters (F8)
--    TOKENS ONLY. Two mockup hues have no token: the teal of an internal move (GODOWN TRF chip, "24 ↔ internal",
--    Reserved, "BATCH + EXPIRY tracked") is drawn in the success family, and the violet of BRANCH OUT / BRANCH IN in the
--    primary family. The mockup's own literals are noted beside those lines (mock_lib TEAL #0F766E / PTEAL #DCF3F0,
--    VIO #6D28D9 / PVIO #EDE9FE). The user, 2026-11-11: keep the token stand-ins. */
--
-- /* 1. the page + the title band: title, context line, the FY pill */
-- QDialog#ItemLedgerEntry,
-- QWidget QDialog#ItemLedgerEntry { background-color: {{surface}}; }
-- QDialog#ItemLedgerEntry QLabel#ilTitle { color: {{text}}; font-size: 19px; font-weight: 800; }
-- QDialog#ItemLedgerEntry QLabel#ilContext { color: {{text.muted}}; font-size: 11px; }
-- QDialog#ItemLedgerEntry QLabel#ilYear { background: {{info.bg}}; color: {{info}}; font-size: 11px; font-weight: 600;
--     border-radius: 9px; padding: 2px 10px; }
--
-- /* 2. the tabs: muted words with their Ctrl+n key, the current one in the brand with a 2px underline */
-- QDialog#ItemLedgerEntry QFrame#ilTabStrip { background: transparent; border: none; border-bottom: 1px solid {{border}}; }
-- QDialog#ItemLedgerEntry QTabBar#ilTabs { background: transparent; }
-- QDialog#ItemLedgerEntry QTabBar#ilTabs::tab { background: transparent; color: {{text.muted}}; border: none;
--     border-bottom: 2px solid transparent; padding: 5px 12px 6px 12px; margin-right: 6px; font-size: 13px; font-weight: 600; }
-- QDialog#ItemLedgerEntry QTabBar#ilTabs::tab:hover { color: {{text}}; background: transparent; }
-- QDialog#ItemLedgerEntry QTabBar#ilTabs::tab:selected { color: {{primary}}; border-bottom: 2px solid {{primary}}; background: transparent; }
-- QDialog#ItemLedgerEntry QTabBar#ilTabs::tab:disabled { color: {{border}}; }
-- QDialog#ItemLedgerEntry QLabel#ilTabKey { color: {{text.muted}}; font-size: 10px; font-weight: normal; background: transparent; }
-- QDialog#ItemLedgerEntry QTabWidget#ilBody::pane { border: none; background: transparent; top: 0px; }
--
-- /* 3. the strip: one grey card; captions left of their fields, the required star, the FILTERS line under */
-- QDialog#ItemLedgerEntry QFrame#ilStrip { background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#ItemLedgerEntry QFrame#ilStrip QLabel { background: transparent; }
-- QDialog#ItemLedgerEntry QLabel[nexRole="ilFieldLabel"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#ItemLedgerEntry QLabel[nexRole="ilRequired"] { color: {{danger}}; font-size: 12px; font-weight: bold; }
-- QDialog#ItemLedgerEntry QLabel#ilFieldKey { color: {{text.muted}}; font-size: 10px; background: transparent; }
-- QDialog#ItemLedgerEntry QLabel#ilFiltersCap { color: {{text.muted}}; font-size: 10px; font-weight: bold; }
-- QDialog#ItemLedgerEntry QLabel[nexRole="ilFilterCap"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#ItemLedgerEntry QLabel[nexRole="ilFilterVal"] { color: {{text}}; font-size: 11px; font-weight: 600; }
-- QDialog#ItemLedgerEntry QLabel[nexRole="ilStripHint"] { color: {{text.muted}}; font-size: 11px; }
--
-- /* 4. the item's facts: grey chips; tracked = teal (success family), reorder BELOW = amber */
-- QDialog#ItemLedgerEntry QFrame#ilFacts { background: transparent; border: none; }
-- QDialog#ItemLedgerEntry QLabel[nexRole="ilFact"] { background: {{surface.alt}}; color: {{text}}; font-size: 11px;
--     font-weight: 600; border-radius: 10px; padding: 2px 10px; }
-- QDialog#ItemLedgerEntry QLabel[nexRole="ilFact"][nexTone="teal"] { background: {{success.bg}}; color: {{success}}; }   /* mockup PTEAL / TEAL */
-- QDialog#ItemLedgerEntry QLabel[nexRole="ilFact"][nexTone="amber"] { background: {{warning.bg}}; color: {{warning}}; }
-- QDialog#ItemLedgerEntry QLabel[nexRole="ilStepHint"] { color: {{text.muted}}; font-size: 11px; }
--
-- /* 5. the six tiles: a coloured left edge, the caption, the figure in the tile's colour, a muted sub-line */
-- QDialog#ItemLedgerEntry QFrame[nexRole="ilTile"] { background: {{surface}}; border: 1px solid {{border}};
--     border-left: 4px solid {{text}}; border-radius: 4px; }
-- QDialog#ItemLedgerEntry QFrame[nexRole="ilTile"][nexTone="credit"] { border-left-color: {{success}}; }
-- QDialog#ItemLedgerEntry QFrame[nexRole="ilTile"][nexTone="accent"] { border-left-color: {{primary}}; }
-- QDialog#ItemLedgerEntry QFrame[nexRole="ilTile"][nexTone="muted"] { border-left-color: {{text.muted}}; }
-- QDialog#ItemLedgerEntry QFrame[nexRole="ilTile"] QLabel { background: transparent; border: none; }
-- QDialog#ItemLedgerEntry QFrame[nexRole="ilTile"] QLabel#tileHeading { color: {{text.muted}}; font-size: 10px; font-weight: 600; }
-- QDialog#ItemLedgerEntry QFrame[nexRole="ilTile"] QLabel#tileValue { color: {{text}}; font-size: 19px; font-weight: 800; }
-- QDialog#ItemLedgerEntry QFrame[nexRole="ilTile"] QLabel#tileValue[nexTone="credit"] { color: {{success}}; }
-- QDialog#ItemLedgerEntry QFrame[nexRole="ilTile"] QLabel#tileValue[nexTone="accent"] { color: {{primary}}; }
-- QDialog#ItemLedgerEntry QFrame[nexRole="ilTile"] QLabel#tileCaption { color: {{text.muted}}; font-size: 10px; }
--
-- /* 6. section heads (VOUCHERS, BY VOUCHER TYPE, STOCK NOW, DAY-WISE, MONTH-WISE): bold caps in the brand, a mono note */
-- QDialog#ItemLedgerEntry QFrame[nexRole="ilSectionHead"] { background: transparent; border: none; border-bottom: 1px solid {{border}}; }
-- QDialog#ItemLedgerEntry QLabel[nexRole="ilSectionTitle"] { color: {{primary}}; font-size: 11px; font-weight: 800; background: transparent; }
-- QDialog#ItemLedgerEntry QLabel[nexRole="ilSectionNote"] { color: {{text.muted}}; font-family: "DejaVu Sans Mono", "Consolas", monospace;
--     font-size: 10px; background: transparent; }
-- QDialog#ItemLedgerEntry QLineEdit#ilFind { border: 1px solid {{border}}; border-radius: 3px; padding: 2px 6px;
--     background: {{surface}}; color: {{text}}; font-size: 12px; }
-- /* the splitter between the Vouchers grid and the panes: a thin line across (the panes may be folded away on a short
--    screen; dragging this line brings them back); the position is kept per user */
-- QDialog#ItemLedgerEntry QSplitter#ilSplit::handle { background: transparent; }
-- QDialog#ItemLedgerEntry QSplitter#ilSplit::handle:vertical { background: {{border}}; margin: 3px 0px; }
-- QDialog#ItemLedgerEntry QSplitter#ilSplit::handle:vertical:hover { background: {{primary.soft.border}}; margin: 2px 0px; }
--
-- /* 7. the grid's white box; the room under the rows says why a grid is empty */
-- QDialog#ItemLedgerEntry QFrame[nexRole="ilGridCard"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 3px; }
-- QDialog#ItemLedgerEntry QLabel[nexRole="ilEmpty"] { color: {{text.muted}}; font-size: 13px; background: transparent; }
--
-- /* 8. the selected row, in words: pink for a reversed pair, grey otherwise */
-- QDialog#ItemLedgerEntry QFrame#ilSelected { background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#ItemLedgerEntry QFrame#ilSelected[nexTone="pair"] { background: {{primary.softer}}; border-color: {{primary.soft.border}}; }
-- QDialog#ItemLedgerEntry QFrame#ilSelected QLabel { background: transparent; }
-- QDialog#ItemLedgerEntry QLabel#ilSelHead { color: {{text}}; font-size: 12px; font-weight: bold; }
-- QDialog#ItemLedgerEntry QLabel#ilSelBody { color: {{text.muted}}; font-size: 11px; }
--
-- /* 9. the tie lines (opening + in − out = closing ✓, = Closing ✓) and the notes under the panes */
-- QDialog#ItemLedgerEntry QLabel[nexRole="ilTie"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#ItemLedgerEntry QLabel[nexRole="ilTie"][nexTone="credit"] { color: {{success}}; }
-- QDialog#ItemLedgerEntry QLabel[nexRole="ilTie"][nexTone="danger"] { color: {{danger}}; font-weight: bold; }
-- QDialog#ItemLedgerEntry QLabel[nexRole="ilNote"] { color: {{text.muted}}; font-size: 10px; }
--
-- /* 10. the footer: actions right */
-- QDialog#ItemLedgerEntry QFrame#ilFooter { background: transparent; border: none; border-top: 1px solid {{border}}; }
--
-- /* 11. the grids (ItemLedgerGrid = PartyOutstandingGrid + three roles): no gridlines, a thin line under each row,
--        the focused row tinted with an outline + a brand bar + the ▼ caret; every colour a qproperty */
-- ItemLedgerGrid {
--     background-color: {{surface}};
--     border: none;
--     color: {{text}};
--     font-size: 12px;
--     qproperty-unit: 16;
--     qproperty-rowHeight: 27;
--     qproperty-cellPadding: 7;
--     qproperty-strongWeight: 700;
--     qproperty-pillFontPx: 9;
--     qproperty-toneAccent: {{primary}};
--     qproperty-toneCredit: {{success}};
--     qproperty-toneDanger: {{danger}};
--     qproperty-toneAmber: {{warning}};
--     qproperty-toneOrange: {{warning}};
--     qproperty-toneInfo: {{info}};
--     qproperty-toneTeal: {{success}};              /* mockup TEAL #0F766E */
--     qproperty-toneMuted: {{text.muted}};
--     qproperty-rowLine: {{border}};
--     qproperty-focusRowBg: {{primary.softer}};
--     qproperty-focusRowBorder: {{primary}};
--     qproperty-focusRowBar: {{primary}};
--     qproperty-shadeRowBg: {{surface.alt}};
--     /* the voucher-type chips, by family */
--     qproperty-chipGreyBg: {{surface.alt}};
--     qproperty-chipGreyFg: {{text.muted}};
--     qproperty-chipSaleBg: {{info.bg}};
--     qproperty-chipSaleFg: {{info}};
--     qproperty-chipPurchaseBg: {{success.bg}};
--     qproperty-chipPurchaseFg: {{success}};
--     qproperty-chipInternalBg: {{success.bg}};     /* mockup PTEAL #DCF3F0 */
--     qproperty-chipInternalFg: {{success}};        /* mockup TEAL #0F766E */
--     qproperty-chipBranchBg: {{primary.soft}};     /* mockup PVIO #EDE9FE */
--     qproperty-chipBranchFg: {{primary}};          /* mockup VIO #6D28D9 */
--     qproperty-chipBucketBg: {{warning.bg}};
--     qproperty-chipBucketFg: {{warning}};
--     qproperty-chipAmendedBg: {{warning.bg}};
--     qproperty-chipAmendedFg: {{warning}};
--     qproperty-chipValueBg: {{info.bg}};
--     qproperty-chipValueFg: {{info}};
-- }
-- ItemLedgerGrid::item { border: none; padding: 0px; background: transparent; }
-- ItemLedgerGrid QHeaderView { background-color: {{table.header.bg}}; }
-- ItemLedgerGrid QHeaderView::section:horizontal { background-color: {{table.header.bg}}; color: {{text}}; font-size: 11px;
--     font-weight: bold; padding: 6px 7px; border: none; border-bottom: 1px solid {{border}}; }
-- ItemLedgerGrid QHeaderView::section:horizontal:hover { background-color: {{surface.alt}}; }
-- /* the pinned rows under a grid: the Period total (grey) and the Closing (the brand's pale pink) */
-- ItemLedgerGrid[nexRole="ilTotals"] { background-color: {{surface.alt}}; font-weight: bold; border: none;
--     qproperty-rowLine: {{surface.alt}}; qproperty-topLine: {{border}}; }
-- ItemLedgerGrid[nexRole="ilClosing"] { background-color: {{primary.softer}}; font-weight: bold; border: none;
--     qproperty-rowLine: {{primary.softer}}; qproperty-topLine: {{border}}; }
--
-- /* 12. More filters (F8): caption | field, a grey hint under each field; Reset left, Cancel · Esc / Apply · F5 right */
-- QDialog#ItemLedgerMore { background-color: {{surface}}; font-size: 13px; }
-- QDialog#ItemLedgerMore QFrame#moreHeadRow { background: transparent; border: none; border-bottom: 1px solid {{border}}; }
-- QDialog#ItemLedgerMore QLabel#moreHead { color: {{primary}}; font-size: 13px; font-weight: 800; }
-- QDialog#ItemLedgerMore QLabel#moreWhat { color: {{text.muted}}; font-size: 11px; }
-- QDialog#ItemLedgerMore QLabel[nexRole="moreCap"] { color: {{text}}; font-size: 12px; }
-- QDialog#ItemLedgerMore QLabel[nexRole="moreNote"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#ItemLedgerMore QFrame#moreFoot { background: transparent; border: none; border-top: 1px solid {{border}}; }
--
-- /* ═══ Vehicle Master (menu 125) and Transporters (menu 149) — the two entries, as in the approved mockups ═══
--    ═══ v63 (2026-11-12): was the draft block-vehicle-transporter-1112.qss, at the END of the template, after the
--    Item Ledger block. Mockups: sales/vehicle_master_ui_mockup_v3.png (B · THE ENTRY) and
--    sales/transporter_master_ui_mockup_v2.png. The user's choice from the 11-12 mockup differences (item 6).
--    Both entries are NexCrudForm built in code (vehicle_entry.cpp, transporter_entry.cpp). They have no dialog
--    objectName, so the class name is the selector, as MenuWindow / UserMenuPanel are in Part B:
--      VehicleEntry       src/modules/sales/master/vehicle/vehicle_entry.h
--      TransporterEntry   src/modules/purchase/master/transporter/transporter_entry.h
--    Scoped to these two classes: the other NexCrudForm masters (Agents, Charges, …) do not change.
--    TOKENS ONLY.
--    1. The header badge ("VH" / "TR", QLabel#headerIcon, 54 x 54): the brand's soft tint with the brand colour
--       text, rounded, like the mockup's pink "VH" square.
--    2. Shut fields look shut. Vehicle: Company, Driver mobile, and the Transporter of an own vehicle. Transporter:
--       the Ledger line. A disabled line edit or combo takes the grey fill and grey text of the mockup's boxes. The
--       NexDropdownSingle fields are reached through their inner QLineEdit. Their caption keeps the colour of
--       every other caption, as in the mockup, not the paler disabled-label grey. ═══ */
--
-- /* 1. the header badge */
-- VehicleEntry QLabel#headerIcon,
-- TransporterEntry QLabel#headerIcon { background: {{primary.soft}}; color: {{primary}}; border: 1px solid {{primary.soft.border}};
--     border-radius: 8px; font-size: 16px; font-weight: 700; }
--
-- /* 2. shut fields look shut */
-- VehicleEntry QLineEdit:disabled,
-- VehicleEntry QComboBox:disabled,
-- TransporterEntry QLineEdit:disabled,
-- TransporterEntry QComboBox:disabled { background-color: {{surface.alt}}; color: {{text.muted}}; border: 1px solid {{border}}; }
-- VehicleEntry QLabel[class="fieldLabel"]:disabled,
-- TransporterEntry QLabel[class="fieldLabel"]:disabled { color: {{text}}; }
--
-- /* ═══ Sale Return (menu 13) — the entry screen, its popups, and the Sale Bill's returns chip ═══
--    ═══ v64 (2026-11-14): was the draft block-sale-return-v5-1113.qss (qt-screen, 2026-11-14), at the END of the template,
--    after the v63 text. Plan: sales/plan-sale-return-qt-2026-11-13-v5.md. Mockups: sales/sale_return_ui_mockup_v5.png
--    (sheet 1), sale_return_popups_ui_mockup_v5.png (A, N, B, R, H), sale_return_sale_bill_ui_mockup_v5.png (S1),
--    sale_return_popups_ui_mockup_v4.png (25, C, D, E).
--    v63 had NO rule for QDialog#SaleReturnEntry, so this block styles the whole screen, in the shape
--    of the Purchase Return v45 / v2 blocks (title, pill, captions, section headings, quick bar, the button row).
--    TOKENS ONLY, except the approval purple (#6D28D9 on #EDE9FE), which the Sales Order desk block (v62) already uses
--    for "hold", and the FROM THE SERVER card's #F5F3FF / #DDD6FE (section 7; the violet card of Change Selling Price
--    uses the same pair): the token set has no purple.
--
--    Code sets (nothing here is in code):
--      QLabel#lblStatus    nexTone = draft | posted | cancelled | awaiting | rejected | review-rejected | amending
--                          (sale_return_entry.cpp paintStatus: AWAITING APPROVAL, DRAFT · REJECTED,
--                           POSTED · REVIEW REJECTED, POSTED · AMENDING; CLAIM · DRAFT takes draft)
--      QLabel#lblFactLoyalty nexTone = points (points to take back) · QLabel#lblFactPromo nexTone = warning (a scheme kept)
--      QFrame#nexChip      nexRole = primaryChip on the FIRST salesman / loadman chip (NexDropdownMulti::setPrimaryMark, D49;
--                          the ★ before the name is the widget's)
--    Read through qproperty (the SO desk / Item Ledger way): strongWeight on QDialog#SaleReturnEntry (Qty, Amount, a
--    charge given back) and on QDialog#SaleReturnAdjustDialog (the THIS BILL row's number); 700 in code until set here.
--    Painted from the theme tokens by the delegates (no QSS reaches a painted cell): popup 25's red "THIS BILL" chip
--    (danger / danger.bg) and the Sale Bill's Returned column (warning = part back, danger = all back, text.muted "—").
--      QPushButton#lblReturnChip (SaleBillEntry)  nexTone = partial | full   ("RETURNED 2,651.70 · PARTIAL ›")
--    Sections:
--      1. the screen: surface, title, subtitle, the status pill and its 7 tones
--      2. the quick bar (as Purchase Return v2) and its legend
--      3. after Post: the chips row (mockup v4 E)
--      4. Rejected: the red strip (mockup v5 R)
--      5. THE HEADER / THE ROWS / CHARGES GIVEN BACK: headings, hints, captions, read-only fields, the Bill picker field
--      6. the credit-note card (callout 9)
--      7. FROM THE SERVER (callout 10)
--      8. the button row + the hint
--      9. the popups: A bill picker, N last sales, 25 adjust bills, B refund, C settle help, the line picker
--     10. the Sale Bill's returns chip (S1) ═══ */
--
-- /* 1. the screen */
-- QDialog#SaleReturnEntry,
-- QWidget QDialog#SaleReturnEntry { background-color: {{surface}}; }
-- QDialog#SaleReturnEntry { qproperty-strongWeight: 700; }
-- QDialog#SaleReturnEntry QLabel#lblFormTitle { font-size: 20px; font-weight: bold; color: {{text}}; }
-- QDialog#SaleReturnEntry QLabel#lblSubtitle { color: {{text.muted}}; font-size: 12px; }
-- QDialog#SaleReturnEntry QLabel#lblStatus { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: {{warning}}; background: {{warning.bg}}; }
-- QDialog#SaleReturnEntry QLabel#lblStatus[nexTone="draft"] { color: {{warning}}; background: {{warning.bg}}; }
-- QDialog#SaleReturnEntry QLabel#lblStatus[nexTone="posted"] { color: {{success}}; background: {{success.bg}}; }
-- QDialog#SaleReturnEntry QLabel#lblStatus[nexTone="cancelled"] { color: {{danger}}; background: {{danger.bg}}; }
-- QDialog#SaleReturnEntry QLabel#lblStatus[nexTone="awaiting"] { color: #6D28D9; background: #EDE9FE; }
-- QDialog#SaleReturnEntry QLabel#lblStatus[nexTone="rejected"] { color: {{danger}}; background: {{danger.bg}}; border: 1px solid {{danger}}; padding: 2px 11px; }
-- QDialog#SaleReturnEntry QLabel#lblStatus[nexTone="review-rejected"] { color: {{warning}}; background: {{warning.bg}}; border: 1px solid {{warning}}; padding: 2px 11px; }
-- QDialog#SaleReturnEntry QLabel#lblStatus[nexTone="amending"] { color: {{info}}; background: {{info.bg}}; }
--
-- /* 2. the quick bar */
-- QDialog#SaleReturnEntry QFrame#frameQuick QToolButton { border: 1px solid {{border}}; border-radius: 6px; padding: 2px; background: {{surface}}; }
-- QDialog#SaleReturnEntry QFrame#frameQuick QToolButton:hover { background: {{surface.alt}}; }
-- QDialog#SaleReturnEntry QFrame#frameQuick QToolButton:disabled { background: {{surface.alt}}; border: 1px solid {{surface.alt}}; }
-- QDialog#SaleReturnEntry QFrame#frameQuick QToolButton#btnQuickHelp { color: {{text}}; font-size: 14px; font-weight: bold; }
-- QDialog#SaleReturnEntry QLabel#lblQuickLegend { color: {{text.muted}}; font-family: monospace; font-size: 10px; }
--
-- /* 3. after Post: the chips (credit note · settled · charges · stock · loyalty · IRN) */
-- QDialog#SaleReturnEntry QFrame#framePostedChips QLabel { font-size: 11px; font-weight: bold; padding: 3px 10px; border-radius: 10px; color: {{text.muted}}; background: {{surface.alt}}; }
-- QDialog#SaleReturnEntry QFrame#framePostedChips QLabel#lblChipCredit { color: {{danger}}; background: {{danger.bg}}; }
-- QDialog#SaleReturnEntry QFrame#framePostedChips QLabel#lblChipSettle { color: {{info}}; background: {{info.bg}}; }
-- QDialog#SaleReturnEntry QFrame#framePostedChips QLabel#lblChipCharges,
-- QDialog#SaleReturnEntry QFrame#framePostedChips QLabel#lblChipStock { color: {{text}}; background: {{surface.alt}}; }
-- QDialog#SaleReturnEntry QFrame#framePostedChips QLabel#lblChipLoyalty { color: #6D28D9; background: #EDE9FE; }
-- QDialog#SaleReturnEntry QFrame#framePostedChips QLabel#lblChipIrn { color: {{text.muted}}; background: {{surface.alt}}; font-weight: normal; }
--
-- /* 4. Rejected (D61): the red strip with the rule, the approver, the time and the note */
-- QDialog#SaleReturnEntry QFrame#frameRejected { background: {{danger.bg}}; border: 1px solid {{danger}}; border-radius: 6px; }
-- QDialog#SaleReturnEntry QFrame#frameRejected QLabel#lblRejectedChip { font-size: 10px; font-weight: bold; padding: 2px 8px; border-radius: 8px; color: {{on.primary}}; background: {{danger}}; }
-- QDialog#SaleReturnEntry QFrame#frameRejected QLabel#lblRejectedNote { color: {{text}}; background: transparent; }
--
-- /* 5. the sections, their hints, the captions and the fields */
-- QDialog#SaleReturnEntry QLabel#lblHeaderSection,
-- QDialog#SaleReturnEntry QLabel#lblRowsSection,
-- QDialog#SaleReturnEntry QLabel#lblChargesSection { color: {{primary}}; font-weight: bold; font-size: 12px; }
-- QDialog#SaleReturnEntry QLabel#lblHeaderHint,
-- QDialog#SaleReturnEntry QLabel#lblRowsHint,
-- QDialog#SaleReturnEntry QLabel#lblChargesHint,
-- QDialog#SaleReturnEntry QLabel#lblChargeTicksHint,
-- QDialog#SaleReturnEntry QLabel#lblGridHint,
-- QDialog#SaleReturnEntry QLabel#lblChargesFoot { color: {{text.muted}}; font-family: monospace; font-size: 10px; }
-- QDialog#SaleReturnEntry QLabel[cap="true"] { color: {{text.muted}}; }
-- QDialog#SaleReturnEntry QLabel[cap="true"]:disabled { color: {{text.muted}}; }
-- QDialog#SaleReturnEntry QLineEdit:read-only { background: {{surface.alt}}; color: {{text.muted}}; }
-- /* Bill is a picker field: it reads like a field until the return keeps its bill (as Purchase Return's txtBill) */
-- QDialog#SaleReturnEntry QLineEdit#ddBill:read-only { background: {{surface}}; color: {{text}}; }
-- QDialog#SaleReturnEntry QLineEdit#ddBill:focus { border: 1px solid {{primary}}; }
-- QDialog#SaleReturnEntry QLineEdit#ddBill:disabled { background: {{surface.alt}}; color: {{text.muted}}; }
-- /* Transport opens its band on a click: a field, not a greyed read-only one */
-- QDialog#SaleReturnEntry QLineEdit#txtTransport:read-only { background: {{surface}}; color: {{text}}; }
-- QDialog#SaleReturnEntry QLineEdit:disabled,
-- QDialog#SaleReturnEntry QComboBox:disabled { background-color: {{surface.alt}}; color: {{text.muted}}; }
-- /* Salesman / Loadman chips (NexDropdownMulti): the box spans its cell, greyed with the rest once posted */
-- QDialog#SaleReturnEntry NexDropdownMulti QFrame#nexTokenFrame { border: 1px solid {{border}}; border-radius: 4px; background: {{surface}}; }
-- /* v66 (2026-11-17): :disabled on the FRAME, which is disabled with its NexDropdownMulti (setEnabled(edit)): Qt drops a
--    pseudo-state on an ANCESTOR selector, so v64's "NexDropdownMulti:disabled QFrame#nexTokenFrame" matched always and
--    greyed the Salesman / Loadman boxes while they were editable (the Delivery Challan block's fix, qt-screen 11-16) */
-- QDialog#SaleReturnEntry NexDropdownMulti QFrame#nexTokenFrame:disabled { background: {{surface.alt}}; }
-- /* the typing surface after the chips stays short (the list opens under it), so the names and the cursor share ONE line
--    as in the mockup (callout 5); a crew too long for the box still wraps to a second line rather than hide a name */
-- QDialog#SaleReturnEntry QFrame#nexTokenFrame QLineEdit { background: transparent; border: none; min-width: 24px; max-width: 48px; }
-- /* the chips: plain grey; the first (the primary, ★) in the brand's soft tint with its border (mockup v5 callout 5) */
-- QDialog#SaleReturnEntry QFrame#nexChip { background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 10px; }
-- QDialog#SaleReturnEntry QFrame#nexChip QLabel { color: {{text}}; }
-- QDialog#SaleReturnEntry QFrame#nexChip QPushButton { color: {{text.muted}}; }
-- /* the x keeps the shared chip's brand hover (QFrame#nexChip QPushButton:hover), which the line above outranks */
-- QDialog#SaleReturnEntry QFrame#nexChip QPushButton:hover { color: {{primary}}; }
-- QDialog#SaleReturnEntry QFrame#nexChip[nexRole="primaryChip"] { background: {{primary.soft}}; border: 1px solid {{primary}}; }
-- QDialog#SaleReturnEntry QFrame#nexChip[nexRole="primaryChip"] QLabel { color: {{primary}}; }
-- QDialog#SaleReturnEntry QCheckBox { color: {{text}}; spacing: 6px; }
-- QDialog#SaleReturnEntry QCheckBox:disabled { color: {{text.muted}}; }
--
-- /* 6. the credit-note card */
-- QDialog#SaleReturnEntry QFrame#frameCreditNote { background: {{surface}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#SaleReturnEntry QFrame#frameCreditNote QLabel { background: transparent; color: {{text}}; }
-- QDialog#SaleReturnEntry QFrame#frameCreditNote QLabel#lblCnCaption { color: {{text.muted}}; font-size: 11px; font-weight: bold; }
-- QDialog#SaleReturnEntry QFrame#frameCreditNote QLabel#lblCnAmount { font-size: 22px; font-weight: bold; color: {{text}}; }
-- QDialog#SaleReturnEntry QFrame#frameCreditNote QLabel[cap="true"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#SaleReturnEntry QFrame#frameCreditNote QLabel#lblCnFoot { color: {{text.muted}}; font-size: 10px; }
-- QDialog#SaleReturnEntry QFrame#frameCreditNote QLabel#lblCnQty,
-- QDialog#SaleReturnEntry QFrame#frameCreditNote QLabel#lblCnSettles { color: {{text}}; }
-- QDialog#SaleReturnEntry QFrame#frameCreditNote QLabel#lblSettlesLink { color: {{info}}; }
--
-- /* 7. FROM THE SERVER: shown, never typed */
-- QDialog#SaleReturnEntry QFrame#frameServerFacts { background: #F5F3FF; border: 1px solid #DDD6FE; border-radius: 6px; }
-- QDialog#SaleReturnEntry QFrame#frameServerFacts QFrame { background: transparent; border: none; }
-- QDialog#SaleReturnEntry QFrame#frameServerFacts QLabel { background: transparent; color: {{text}}; }
-- QDialog#SaleReturnEntry QFrame#frameServerFacts QLabel#lblFactsTitle { color: #6D28D9; font-weight: bold; font-size: 11px; }
-- QDialog#SaleReturnEntry QFrame#frameServerFacts QLabel#lblFactsSub { color: {{text.muted}}; font-size: 10px; }
-- QDialog#SaleReturnEntry QFrame#frameServerFacts QLabel[cap="true"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#SaleReturnEntry QFrame#frameServerFacts QLabel#lblFactLoyalty[nexTone="points"] { color: #6D28D9; }
-- QDialog#SaleReturnEntry QFrame#frameServerFacts QLabel#lblFactPromo[nexTone="warning"] { color: {{warning}}; }
--
-- /* 8. the button row and the hint beside Refund */
-- QDialog#SaleReturnEntry QFrame#frameButtons { background: {{surface}}; border-top: 1px solid {{border}}; }
-- QDialog#SaleReturnEntry QLabel#lblHint { color: {{text.muted}}; }
--
-- /* 9. the popups — title, the muted lines, captions, the totals strips */
-- QDialog#SaleReturnBillPicker,
-- QDialog#SaleReturnLastSalesDialog,
-- QDialog#SaleReturnAdjustDialog,
-- QDialog#SaleReturnRefundDialog,
-- QDialog#SaleReturnSettleHelp,
-- QDialog#SaleReturnLinePickDialog { background: {{surface}}; }
-- QDialog#SaleReturnBillPicker QLabel[nexRole="dlgTitle"],
-- QDialog#SaleReturnLastSalesDialog QLabel[nexRole="dlgTitle"],
-- QDialog#SaleReturnAdjustDialog QLabel[nexRole="dlgTitle"],
-- QDialog#SaleReturnRefundDialog QLabel[nexRole="dlgTitle"],
-- QDialog#SaleReturnSettleHelp QLabel[nexRole="dlgTitle"],
-- QDialog#SaleReturnLinePickDialog QLabel[nexRole="dlgTitle"] { color: {{text}}; font-size: 18px; font-weight: bold; }
-- QDialog#SaleReturnBillPicker QLabel[nexRole="dlgMuted"],
-- QDialog#SaleReturnLastSalesDialog QLabel[nexRole="dlgMuted"],
-- QDialog#SaleReturnAdjustDialog QLabel[nexRole="dlgMuted"],
-- QDialog#SaleReturnRefundDialog QLabel[nexRole="dlgMuted"],
-- QDialog#SaleReturnSettleHelp QLabel[nexRole="dlgMuted"],
-- QDialog#SaleReturnLinePickDialog QLabel[nexRole="dlgMuted"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#SaleReturnBillPicker QLabel[cap="true"] { color: {{text.muted}}; }
-- QDialog#SaleReturnBillPicker QLineEdit#txtSearch { min-height: 26px; }
-- QDialog#SaleReturnBillPicker QLineEdit#txtSearch:focus { border: 1px solid {{primary}}; }
-- QDialog#SaleReturnBillPicker QCheckBox { color: {{text}}; spacing: 6px; }
-- QDialog#SaleReturnAdjustDialog { qproperty-strongWeight: 700; }
-- /* B: "How the share is worked out" — the card beside the refund (mockup v5 B) */
-- QDialog#SaleReturnRefundDialog QFrame#frameShareHelp { background: {{surface}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#SaleReturnRefundDialog QFrame#frameShareHelp QLabel { background: transparent; color: {{text.muted}}; font-size: 11px; }
-- QDialog#SaleReturnRefundDialog QFrame#frameShareHelp QLabel#lblShareHelpTitle { color: {{text}}; font-size: 16px; font-weight: bold; }
-- /* B: "GIVEN BACK WITHOUT MONEY — set by the server, not typed" */
-- QDialog#SaleReturnRefundDialog QLabel#lblNoMoneyTitle { color: #6D28D9; font-weight: bold; font-size: 11px; }
-- /* 25 and B: the figures strip under the grid */
-- QDialog#SaleReturnAdjustDialog QFrame#frameAdjustTotals,
-- QDialog#SaleReturnRefundDialog QFrame#frameRefundTotals { background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#SaleReturnAdjustDialog QFrame#frameAdjustTotals QFrame,
-- QDialog#SaleReturnRefundDialog QFrame#frameRefundTotals QFrame { background: transparent; border: none; }
-- QDialog#SaleReturnAdjustDialog QFrame#frameAdjustTotals QLabel,
-- QDialog#SaleReturnRefundDialog QFrame#frameRefundTotals QLabel { background: transparent; color: {{text}}; }
-- QDialog#SaleReturnAdjustDialog QFrame#frameAdjustTotals QLabel[cap="true"],
-- QDialog#SaleReturnRefundDialog QFrame#frameRefundTotals QLabel[cap="true"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#SaleReturnAdjustDialog QLabel#lblAdjAdjusted { color: {{info}}; }
-- QDialog#SaleReturnAdjustDialog QLabel#lblAdjLeft,
-- QDialog#SaleReturnRefundDialog QLabel#lblRefLeft,
-- QDialog#SaleReturnRefundDialog QLabel#lblRefPointsBack { color: #6D28D9; }
-- QDialog#SaleReturnRefundDialog QLabel#lblRefRefunded { color: {{danger}}; }
-- QDialog#SaleReturnAdjustDialog QLabel#lblAdjustFoot,
-- QDialog#SaleReturnRefundDialog QLabel#lblRefundFoot,
-- QDialog#SaleReturnRefundDialog QLabel#lblTenderHint,
-- QDialog#SaleReturnBillPicker QLabel#lblPickerKeys,
-- QDialog#SaleReturnLastSalesDialog QLabel#lblSalesFoot { color: {{text.muted}}; font-size: 11px; }
--
-- /* 10. the Sale Bill's returns chip (S1, D62): "RETURNED 2,651.70 · PARTIAL ›" — a click opens the Sale Returns list */
-- QDialog#SaleBillEntry QPushButton#lblReturnChip { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; border: 1px solid {{warning}};
--     color: {{warning}}; background: {{warning.bg}}; text-align: center; }
-- QDialog#SaleBillEntry QPushButton#lblReturnChip[nexTone="partial"] { color: {{warning}}; background: {{warning.bg}}; border: 1px solid {{warning}}; }
-- QDialog#SaleBillEntry QPushButton#lblReturnChip[nexTone="full"] { color: {{danger}}; background: {{danger.bg}}; border: 1px solid {{danger}}; }
-- QDialog#SaleBillEntry QPushButton#lblReturnChip:hover { background: {{surface.alt}}; }
--
-- /* ═══ Stock Summary (menu 302, Reports › Stock Reports) — mockup v2 (share/report/stock_summary_ui_mockup_v2.png) ═══
--    ═══ v65 (2026-11-14): was the draft block-stock-summary-1114.qss (qt-screen, 2026-11-14), at the END of the template,
--    after the v64 text (Sale Return). Layout: NexERP src/modules/inventory/report/stocksummary/stock_summary_entry.ui
--    and stock_summary_more.ui. Selectors:
--      QDialog#StockSummaryEntry  the screen (title + pills, tabs, the strip + FILTERS line, the stale banner, six tiles,
--                                 the section heads, Find + the filter chip, the tie lines, the item's facts, the footer)
--      StockSummaryGrid           every grid of the screen. It is an ItemLedgerGrid, so the v63 "ItemLedgerGrid" rules
--                                 (colours of the rows, the focused row, the header, [nexRole="ilTotals"]) reach it too;
--                                 below only what is this report's own: the row chips, the negative row, the
--                                 "sent from this branch" row, the name's weight, the Movement pane.
--      QDialog#StockSummaryMore   More filters · F8
--      ItemLedgerGrid[nexRole="ilCostAdj"]   the Item Ledger's new "Cost adj." pinned row (P2-IL, same job)
--    TOKENS ONLY. The mockup's orange (NON-SALEABLE) and teal (RESERVED) have no token: drawn in the warning and success
--    families (the Item Ledger's stand-ins, user 2026-11-11). Mockup literals noted beside those lines. */
--
-- /* 1. the page + the title band: title, context line, the "as of" and FY pills */
-- QDialog#StockSummaryEntry,
-- QWidget QDialog#StockSummaryEntry { background-color: {{surface}}; }
-- QDialog#StockSummaryEntry QLabel#ssTitle { color: {{text}}; font-size: 19px; font-weight: 800; }
-- QDialog#StockSummaryEntry QLabel#ssContext { color: {{text.muted}}; font-size: 11px; }
-- QDialog#StockSummaryEntry QLabel#ssAsOf { background: {{surface.alt}}; color: {{text.muted}}; font-size: 11px;
--     border-radius: 9px; padding: 2px 10px; }
-- QDialog#StockSummaryEntry QLabel#ssYear { background: {{info.bg}}; color: {{info}}; font-size: 11px; font-weight: 600;
--     border-radius: 9px; padding: 2px 10px; }
--
-- /* 2. the tabs: muted words with their Ctrl+n key, the current one in the brand with a 2px underline */
-- QDialog#StockSummaryEntry QFrame#ssTabStrip { background: transparent; border: none; border-bottom: 1px solid {{border}}; }
-- QDialog#StockSummaryEntry QTabBar#ssTabs { background: transparent; }
-- QDialog#StockSummaryEntry QTabBar#ssTabs::tab { background: transparent; color: {{text.muted}}; border: none;
--     border-bottom: 2px solid transparent; padding: 5px 12px 6px 12px; margin-right: 6px; font-size: 13px; font-weight: 600; }
-- QDialog#StockSummaryEntry QTabBar#ssTabs::tab:hover { color: {{text}}; background: transparent; }
-- QDialog#StockSummaryEntry QTabBar#ssTabs::tab:selected { color: {{primary}}; border-bottom: 2px solid {{primary}}; background: transparent; }
-- QDialog#StockSummaryEntry QTabBar#ssTabs::tab:disabled { color: {{border}}; }
-- QDialog#StockSummaryEntry QLabel#ssTabKey { color: {{text.muted}}; font-size: 10px; font-weight: normal; background: transparent; }
-- QDialog#StockSummaryEntry QTabWidget#ssBody::pane { border: none; background: transparent; top: 0px; }
--
-- /* 3. the strip: one grey card; captions left of their fields, the required star, the FILTERS line under */
-- QDialog#StockSummaryEntry QFrame#ssStrip { background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#StockSummaryEntry QFrame#ssStrip QLabel { background: transparent; }
-- QDialog#StockSummaryEntry QLabel[nexRole="ssFieldLabel"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#StockSummaryEntry QLabel[nexRole="ssRequired"] { color: {{danger}}; font-size: 12px; font-weight: bold; }
-- QDialog#StockSummaryEntry QLabel#ssFiltersCap { color: {{text.muted}}; font-size: 10px; font-weight: bold; }
-- QDialog#StockSummaryEntry QLabel[nexRole="ssFilterCap"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#StockSummaryEntry QLabel[nexRole="ssFilterVal"] { color: {{text}}; font-size: 11px; font-weight: 600; }
-- QDialog#StockSummaryEntry QLabel[nexRole="ssStripHint"] { color: {{text.muted}}; font-size: 11px; }
--
-- /* 4. the stale banner (D32): a page field changed after Show */
-- QDialog#StockSummaryEntry QLabel#ssStale { background: {{warning.bg}}; color: {{warning}}; border: 1px solid {{warning}};
--     border-radius: 4px; padding: 4px 10px; font-size: 12px; font-weight: 600; }
--
-- /* 5. the six tiles: a coloured left edge, the caption, the figure, a muted sub-line; a click filters the run
--       (the tile in use is tinted); greyed while the report is stale */
-- QDialog#StockSummaryEntry QFrame[nexRole="ssTile"] { background: {{surface}}; border: 1px solid {{border}};
--     border-left: 4px solid {{text}}; border-radius: 4px; }
-- QDialog#StockSummaryEntry QFrame[nexRole="ssTile"][nexTone="accent"] { border-left-color: {{primary}}; }
-- QDialog#StockSummaryEntry QFrame[nexRole="ssTile"][nexTone="danger"] { border-left-color: {{danger}}; }
-- QDialog#StockSummaryEntry QFrame[nexRole="ssTile"][nexTone="orange"] { border-left-color: {{warning}}; }   /* mockup ORANGE */
-- QDialog#StockSummaryEntry QFrame[nexRole="ssTile"][nexTone="info"] { border-left-color: {{info}}; }
-- QDialog#StockSummaryEntry QFrame[nexRole="ssTile"][nexTone="teal"] { border-left-color: {{success}}; }      /* mockup TEAL #0F766E */
-- QDialog#StockSummaryEntry QFrame[nexRole="ssTile"]:hover { background: {{surface.alt}}; }
-- QDialog#StockSummaryEntry QFrame[nexRole="ssTile"][ssOn="true"] { background: {{primary.softer}}; border-color: {{primary.soft.border}}; }
-- QDialog#StockSummaryEntry QFrame[nexRole="ssTile"] QLabel { background: transparent; border: none; }
-- QDialog#StockSummaryEntry QFrame[nexRole="ssTile"] QLabel#tileHeading { color: {{text.muted}}; font-size: 10px; font-weight: 600; }
-- QDialog#StockSummaryEntry QFrame[nexRole="ssTile"] QLabel#tileValue { color: {{text}}; font-size: 19px; font-weight: 800; }
-- QDialog#StockSummaryEntry QFrame[nexRole="ssTile"] QLabel#tileValue[nexTone="accent"] { color: {{primary}}; }
-- QDialog#StockSummaryEntry QFrame[nexRole="ssTile"] QLabel#tileValue[nexTone="danger"] { color: {{danger}}; }
-- QDialog#StockSummaryEntry QFrame[nexRole="ssTile"] QLabel#tileCaption { color: {{text.muted}}; font-size: 10px; }
-- QDialog#StockSummaryEntry QFrame[nexRole="ssTile"] QLabel#tileValue:disabled { color: {{text.muted}}; }   /* the pseudo-state on the label: Qt ignores it on an ancestor */
--
-- /* 6. section heads (ITEMS, LOTS & GODOWNS, MOVEMENT, GROUP SUMMARY, GODOWN-WISE, BRANCH-WISE): bold caps in the brand,
--       a mono note; Find with its key inside; the run filter's chip ("Brand: Daily Choice · Negative stock   ×") */
-- QDialog#StockSummaryEntry QFrame[nexRole="ssSectionHead"] { background: transparent; border: none; border-bottom: 1px solid {{border}}; }
-- QDialog#StockSummaryEntry QLabel[nexRole="ssSectionTitle"] { color: {{primary}}; font-size: 11px; font-weight: 800; background: transparent; }
-- QDialog#StockSummaryEntry QLabel[nexRole="ssSectionNote"] { color: {{text.muted}}; font-family: "DejaVu Sans Mono", "Consolas", monospace;
--     font-size: 10px; background: transparent; }
-- /* Branch-wise head, right: "Tile and group filters apply to Item-wise only" while such a filter is on (review S5, 2026-11-14) */
-- QDialog#StockSummaryEntry QLabel#lblBranchesViewNote { color: {{text.muted}}; font-size: 11px; font-style: italic; background: transparent; }
-- QDialog#StockSummaryEntry QLineEdit#ssFind { border: 1px solid {{border}}; border-radius: 3px; padding: 2px 6px;
--     background: {{surface}}; color: {{text}}; font-size: 12px; }
-- QDialog#StockSummaryEntry QLabel#ssFieldKey { color: {{text.muted}}; font-size: 10px; background: transparent; }
-- QDialog#StockSummaryEntry QPushButton#ssFilterChip { background: {{primary.softer}}; color: {{primary}};
--     border: 1px solid {{primary.soft.border}}; border-radius: 10px; padding: 2px 10px; font-size: 11px; font-weight: 600; min-height: 0px; }
-- QDialog#StockSummaryEntry QPushButton#ssFilterChip:hover { background: {{primary.soft}}; }
-- /* the splitter between the Item-wise grid and the panes: a thin line across (kept per user; folds on a short screen) */
-- QDialog#StockSummaryEntry QSplitter#ssSplit::handle { background: transparent; }
-- QDialog#StockSummaryEntry QSplitter#ssSplit::handle:vertical { background: {{border}}; margin: 3px 0px; }
-- QDialog#StockSummaryEntry QSplitter#ssSplit::handle:vertical:hover { background: {{primary.soft.border}}; margin: 2px 0px; }
--
-- /* 7. the grids' white box; the room under the rows says why a grid is empty; the Movement pane has no box */
-- QDialog#StockSummaryEntry QFrame[nexRole="ssGridCard"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 3px; }
-- QDialog#StockSummaryEntry QFrame[nexRole="ssMoveCard"] { background: transparent; border: none; }
-- QDialog#StockSummaryEntry QLabel[nexRole="ssEmpty"] { color: {{text.muted}}; font-size: 13px; background: transparent; }
--
-- /* 8. the tie lines (= Stock now ✓ … / ≠ Stock now on n items — show them / = grid row ✓ …) and the notes */
-- QDialog#StockSummaryEntry QLabel[nexRole="ssTie"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#StockSummaryEntry QLabel[nexRole="ssTie"][nexTone="credit"] { color: {{success}}; }
-- QDialog#StockSummaryEntry QLabel[nexRole="ssTie"][nexTone="danger"] { color: {{danger}}; font-weight: bold; text-decoration: underline; }
-- QDialog#StockSummaryEntry QLabel[nexRole="ssNote"] { color: {{text.muted}}; font-size: 11px; }
--
-- /* 9. the item's facts under the lots: a grey box of caption / value pairs; BELOW REORDER an amber chip */
-- QDialog#StockSummaryEntry QFrame#ssFacts { background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#StockSummaryEntry QFrame#ssFacts QLabel { background: transparent; }
-- QDialog#StockSummaryEntry QLabel[nexRole="ssFactCap"] { color: {{text.muted}}; font-size: 10px; font-weight: 600; }
-- QDialog#StockSummaryEntry QLabel[nexRole="ssFactVal"] { color: {{text}}; font-size: 12px; }
-- QDialog#StockSummaryEntry QFrame#ssFacts QLabel[nexRole="ssFactChip"] { background: {{warning.bg}}; color: {{warning}};
--     font-size: 9px; font-weight: bold; border-radius: 8px; padding: 1px 8px; }
--
-- /* 10. the footer: actions right */
-- QDialog#StockSummaryEntry QFrame#ssFooter { background: transparent; border: none; border-top: 1px solid {{border}}; }
--
-- /* 11. the grids (StockSummaryGrid = ItemLedgerGrid + this report's roles): the row chips by tone, the negative row,
--        the "sent from this branch" row (info), the item's name a little bolder */
-- StockSummaryGrid {
--     qproperty-pillDangerBg: {{danger.bg}};        /* mockup PRED #FCE9E9; danger.bg so it still shows on a negative row */
--     qproperty-pillDangerFg: {{danger}};
--     qproperty-pillAmberBg: {{warning.bg}};
--     qproperty-pillAmberFg: {{warning}};
--     qproperty-pillMutedBg: {{surface.alt}};
--     qproperty-pillMutedFg: {{text.muted}};
--     qproperty-negativeRowBg: {{primary.softer}};  /* mockup #FEF2F2 (no token); the focused row's tint, its outline tells them apart */
--     qproperty-infoRowBg: {{info.bg}};
--     qproperty-nameWeight: 600;
-- }
-- /* stale (D32: a page field changed after Show, the body is disabled until F5): the plain text greys; the figures'
--    tones stay (they are qproperties) */
-- QDialog#StockSummaryEntry StockSummaryGrid:disabled { color: {{text.muted}}; }
-- /* the Movement pane: a plain list (no box, no row lines, muted headings), the closing under a rule */
-- StockSummaryGrid#ssMove { background-color: transparent; qproperty-rowLine: transparent; qproperty-rowHeight: 22; }
-- StockSummaryGrid#ssMove QHeaderView { background-color: transparent; }
-- StockSummaryGrid#ssMove QHeaderView::section:horizontal { background-color: transparent; color: {{text.muted}};
--     font-weight: normal; border: none; }
-- StockSummaryGrid[nexRole="ssMoveTotal"] { background-color: transparent; font-weight: bold; border: none;
--     qproperty-rowHeight: 26; qproperty-rowLine: transparent; qproperty-topLine: {{border}}; }
--
-- /* 12. More filters · F8: caption | field, a grey hint under each field; Reset left, Cancel · Esc / Apply · F5 right */
-- QDialog#StockSummaryMore { background-color: {{surface}}; font-size: 13px; }
-- QDialog#StockSummaryMore QFrame#moreHeadRow { background: transparent; border: none; border-bottom: 1px solid {{border}}; }
-- QDialog#StockSummaryMore QLabel#moreHead { color: {{primary}}; font-size: 13px; font-weight: 800; }
-- QDialog#StockSummaryMore QLabel#moreWhat { color: {{text.muted}}; font-size: 11px; }
-- QDialog#StockSummaryMore QLabel[nexRole="moreCap"] { color: {{text}}; font-size: 12px; }
-- QDialog#StockSummaryMore QLabel[nexRole="moreNote"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#StockSummaryMore QFrame#moreFoot { background: transparent; border: none; border-top: 1px solid {{border}}; }
--
-- /* 13. the Item Ledger (menu 301, P2-IL): the "Cost adj." pinned row between the Period total and the Closing,
--        shown when the engine's closing value differs from the rows' sum — grey as the Period total, not bold.
--        Day-wise and Month-wise have one too, over their Total / Year to date row (review S4, 2026-11-14) */
-- ItemLedgerGrid[nexRole="ilCostAdj"] { background-color: {{surface.alt}}; border: none;
--     qproperty-rowLine: {{surface.alt}}; qproperty-topLine: transparent; }
--
-- /* ═══ Voucher Types (menu 303, Settings › Configuration) + the Sales Bill's Voucher Type pick ═══
--    ═══ v66 (2026-11-17): was the draft block-voucher-types-1115.qss (qt-screen, 2026-11-15), at the END of the template,
--    after the v65 text (Stock Summary); the delivery block and the Delivery Challan block follow it.
--    Plan: accounts/plan-voucher-types-2026-11-14.md §8. Mockup: accounts/voucher_type_master_ui_mockup_v2.png (A, B, B2, C1).
--    Layout: NexERP src/modules/admin/settings/voucher_types/voucher_type_master.ui; the bill pick in
--    src/modules/sales/salebill/sale_bill_entry.ui (grpBillInfo row 0).
--    TOKENS ONLY. v65 had no rule for QDialog#VoucherTypeMaster, so this block styles the whole screen.
--
--    Code sets (nothing here is in code):
--      QLabel#pillKind      nexTone = doc | register | numbering        (Document / Voucher Register / Numbering only)
--      QLabel#pillActive    nexTone = success | muted                   (Active / Inactive)
--      QLineEdit            vtLocked = true on a box fixed by the rule (Company always; a base's Name / Abbreviation /
--                           Type; Prefix / Width on a row its screen numbers); the lock icon is a QLineEdit action
--      QProgressBar#barLength, QLabel#lblLen   nexTone = ok | danger    (over the GST 16)
--      QLabel[nexRole="vtCheck"]               nexTone = ok | warning | danger
--      QComboBox#cboDesign  vtFromBase = true on a child's "Same as <base> (…)" entry (no design of its own, N6)
--      QToolButton[nexRole="masterActionButton"] nexKeyHint = on, with a child QLabel#crudKeyHint (the master lists' look)
--    Read through qproperty (painted by the tree's delegate; no QSS reaches a painted row):
--      VoucherTypeTree  groupFg ruleColor abbrFg mutedFg childrenFg childrenBg kindDocFg/Bg kindRegFg/Bg kindNumFg/Bg
--                       groupFontPx chipFontPx strongWeight rowHeight
--    Sections:
--      1. the screen: surface, title, subtitle
--      2. the tree panel: search + its key, filters, the tree, the legend, the count line
--      3. the form panel: head (VT icon, name, code chip, pills), section headings, captions, boxes, locked boxes
--      4. the live preview strip (A11) and the screen-numbered note (B2)
--      5. printing: "no layout yet" / "no assignment yet" (same chip); the inherited box (A16 / B)
--      6. the footer: Cancel · Esc, Save · Ctrl+S
--      7. the Sales Bill's Voucher Type pick (C1) ═══ */
--
-- /* 1. the screen */
-- QDialog#VoucherTypeMaster,
-- QWidget QDialog#VoucherTypeMaster { background-color: {{surface}}; }
-- QDialog#VoucherTypeMaster QLabel#vtTitle { color: {{text}}; font-size: 20px; font-weight: 700; }
-- QDialog#VoucherTypeMaster QLabel#vtSubtitle { color: {{text.muted}}; }
-- QDialog#VoucherTypeMaster QLabel#vtCompany { color: {{text.muted}}; }
--
-- /* 2. the tree panel */
-- QDialog#VoucherTypeMaster QFrame#vtTreePanel { background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 4px; }
-- /* v83: no transparent background on a check box: it hides the box outline */
-- QDialog#VoucherTypeMaster QFrame#vtTreePanel QLabel { background: transparent; }
-- QDialog#VoucherTypeMaster QLineEdit#edtSearch { background: {{surface}}; border: 1px solid {{border}}; border-radius: 3px;
--     padding: 3px 8px; color: {{text}}; }
-- QDialog#VoucherTypeMaster QLabel#vtFieldKey { color: {{text.muted}}; background: transparent; }
-- QDialog#VoucherTypeMaster QComboBox#cboKind { background: {{surface}}; border: 1px solid {{border}}; border-radius: 3px;
--     padding: 2px 8px; color: {{text}}; }
-- QDialog#VoucherTypeMaster VoucherTypeTree#treeTypes { background: transparent; border: none; color: {{text}};
--     selection-background-color: {{primary}}; selection-color: {{on.primary}}; outline: 0;
--     qproperty-groupFg: {{text.muted}};
--     qproperty-ruleColor: {{border}};
--     qproperty-abbrFg: {{text.muted}};
--     qproperty-mutedFg: {{text.muted}};
--     qproperty-childrenFg: {{info}};
--     qproperty-childrenBg: {{info.bg}};
--     qproperty-kindDocFg: {{info}};
--     qproperty-kindDocBg: {{info.bg}};
--     qproperty-kindRegFg: {{success}};
--     qproperty-kindRegBg: {{success.bg}};
--     qproperty-kindNumFg: {{text.muted}};
--     qproperty-kindNumBg: {{border}};
--     qproperty-strongWeight: 600;
--     qproperty-rowHeight: 24; }
-- QDialog#VoucherTypeMaster VoucherTypeTree#treeTypes::item { border: none; padding: 0px; }
-- QDialog#VoucherTypeMaster VoucherTypeTree#treeTypes::item:selected { background: {{primary}}; color: {{on.primary}}; }
-- QDialog#VoucherTypeMaster VoucherTypeTree#treeTypes::branch:selected { background: {{primary}}; }
-- QDialog#VoucherTypeMaster QFrame#vtTreeRule { color: {{border}}; }
-- /* the legend: the same three chips as the tree, at the tree's chip size */
-- QDialog#VoucherTypeMaster QLabel[nexRole="vtKind"] { font-weight: bold; border-radius: 3px;
--     min-width: 18px; max-width: 18px; min-height: 18px; max-height: 18px; }
-- QDialog#VoucherTypeMaster QLabel[nexRole="vtKind"][nexTone="doc"] { color: {{info}}; background: {{info.bg}}; }
-- QDialog#VoucherTypeMaster QLabel[nexRole="vtKind"][nexTone="register"] { color: {{success}}; background: {{success.bg}}; }
-- QDialog#VoucherTypeMaster QLabel[nexRole="vtKind"][nexTone="numbering"] { color: {{text.muted}}; background: {{border}}; }
-- QDialog#VoucherTypeMaster QLabel[nexRole="vtLegend"] { color: {{text.muted}}; }
-- QDialog#VoucherTypeMaster QLabel#lblTreeCount { color: {{text.muted}}; }
--
-- /* 3. the form panel */
-- QDialog#VoucherTypeMaster QFrame#vtFormPanel { background: {{surface}}; border: 1px solid {{border}}; border-radius: 4px; }
-- QDialog#VoucherTypeMaster QFrame#vtFormHead,
-- QDialog#VoucherTypeMaster QFrame#vtFormFoot,
-- QDialog#VoucherTypeMaster QScrollArea#vtFormScroll,
-- QDialog#VoucherTypeMaster QWidget#vtFormBody { background: transparent; border: none; }
-- QDialog#VoucherTypeMaster QFrame#vtFormRule,
-- QDialog#VoucherTypeMaster QFrame#vtFootRule { color: {{border}}; }
-- QDialog#VoucherTypeMaster QLabel#vtIcon { background: {{primary.soft}}; color: {{primary}}; border-radius: 8px; font-weight: 800; }
-- QDialog#VoucherTypeMaster QLabel#lblTypeName { color: {{text}}; font-size: 20px; font-weight: 700; }
-- QDialog#VoucherTypeMaster QLabel#lblTypeCode { color: {{text.muted}}; background: {{surface.alt}}; border-radius: 4px;
--     padding: 1px 7px; }
-- QDialog#VoucherTypeMaster QLabel#lblTypeLine { color: {{text.muted}}; }
-- QDialog#VoucherTypeMaster QLabel[nexRole="pill"] { background: {{surface.alt}}; color: {{text.muted}};
--     font-weight: 600; padding: 3px 10px; border-radius: 11px; }
-- QDialog#VoucherTypeMaster QLabel[nexRole="pill"][nexTone="warning"] { background: {{warning.bg}}; color: {{warning}}; }
-- QDialog#VoucherTypeMaster QLabel[nexRole="pill"][nexTone="info"],
-- QDialog#VoucherTypeMaster QLabel[nexRole="pill"][nexTone="doc"] { background: {{info.bg}}; color: {{info}}; }
-- QDialog#VoucherTypeMaster QLabel[nexRole="pill"][nexTone="register"] { background: {{success.bg}}; color: {{success}}; }
-- QDialog#VoucherTypeMaster QLabel[nexRole="pill"][nexTone="numbering"],
-- QDialog#VoucherTypeMaster QLabel[nexRole="pill"][nexTone="muted"] { background: {{surface.alt}}; color: {{text.muted}}; }
-- QDialog#VoucherTypeMaster QLabel[nexRole="pill"][nexTone="success"] { background: {{success.bg}}; color: {{success}}; }
-- /*    section headings (General / Numbering / Printing / Inherited) with their notes */
-- QDialog#VoucherTypeMaster QLabel[nexRole="vtSection"] { color: {{info}}; font-weight: 700; padding-top: 0px; }
-- QDialog#VoucherTypeMaster QLabel#hdInherited { color: {{text.muted}}; font-weight: 600; }
-- QDialog#VoucherTypeMaster QLabel[nexRole="vtSectionNote"] { color: {{info}}; padding-top: 1px; }
-- /*    captions and boxes */
-- QDialog#VoucherTypeMaster QLabel[nexRole="vtFieldLabel"] { color: {{text.muted}}; }
-- QDialog#VoucherTypeMaster QWidget#vtFormBody QLineEdit,
-- QDialog#VoucherTypeMaster QWidget#vtFormBody QComboBox { background: {{surface}}; border: 1px solid {{border}}; border-radius: 3px;
--     padding: 2px 8px; min-height: 16px; color: {{text}}; }
-- QDialog#VoucherTypeMaster QWidget#vtFormBody QLineEdit:focus,
-- QDialog#VoucherTypeMaster QWidget#vtFormBody QComboBox:focus { border: 1px solid {{primary}}; }
-- QDialog#VoucherTypeMaster QWidget#vtFormBody QComboBox:disabled { color: {{text}}; }
-- QDialog#VoucherTypeMaster QWidget#vtFormBody QComboBox#cboDesign[vtFromBase="true"],
-- QDialog#VoucherTypeMaster QWidget#vtFormBody QComboBox#cboDesign[vtFromBase="true"]:disabled { color: {{text.muted}}; }
-- QDialog#VoucherTypeMaster QWidget#vtFormBody QLineEdit[vtLocked="true"] { background: {{surface.alt}}; color: {{text.muted}}; }
-- QDialog#VoucherTypeMaster QLineEdit#edtCopies { background: {{surface.alt}}; color: {{text.muted}}; }
-- QDialog#VoucherTypeMaster QLabel#lblChildrenList { color: {{text}}; }
-- QDialog#VoucherTypeMaster QCheckBox { color: {{text}}; }
--
-- /* 4. the live preview strip (A11) and the screen-numbered note (B2); mono on the two number lines only */
-- QDialog#VoucherTypeMaster QFrame#vtPreview { background: {{info.bg}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#VoucherTypeMaster QFrame#vtPreview QLabel { background: transparent; }
-- QDialog#VoucherTypeMaster QLabel[nexRole="vtStripCap"] { color: {{info}}; font-weight: 700; }
-- QDialog#VoucherTypeMaster QLabel#lblPrevSample { color: {{info}}; font-family: "DejaVu Sans Mono", "Consolas", monospace;
--     font-weight: 700; }
-- QDialog#VoucherTypeMaster QProgressBar#barLength { background: {{border}}; border: none; border-radius: 4px; }
-- QDialog#VoucherTypeMaster QProgressBar#barLength::chunk { background: {{success}}; border-radius: 4px; }
-- QDialog#VoucherTypeMaster QProgressBar#barLength[nexTone="danger"]::chunk { background: {{danger}}; }
-- QDialog#VoucherTypeMaster QLabel#lblLen { color: {{success}}; font-weight: 700; }
-- QDialog#VoucherTypeMaster QLabel#lblLen[nexTone="danger"] { color: {{danger}}; }
-- QDialog#VoucherTypeMaster QLabel[nexRole="vtCheck"] { color: {{text}}; }
-- QDialog#VoucherTypeMaster QLabel[nexRole="vtCheck"][nexTone="warning"] { color: {{warning}}; }
-- QDialog#VoucherTypeMaster QLabel[nexRole="vtCheck"][nexTone="danger"] { color: {{danger}}; font-weight: 600; }
-- QDialog#VoucherTypeMaster QLabel#lblCounters { color: {{text}}; }
-- QDialog#VoucherTypeMaster QFrame#vtScreenNote { background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#VoucherTypeMaster QFrame#vtScreenNote QLabel { background: transparent; }
-- QDialog#VoucherTypeMaster QLabel#lblPrintedAs { color: {{text}}; font-family: "DejaVu Sans Mono", "Consolas", monospace;
--     font-weight: 700; }
-- QDialog#VoucherTypeMaster QLabel#lblScreenNote { color: {{text.muted}}; }
--
-- /* 5. printing and the inherited box */
-- QDialog#VoucherTypeMaster QLabel[nexRole="vtNoLayout"] { background: {{warning.bg}}; color: {{warning}};
--     font-weight: 600; padding: 2px 8px; border-radius: 9px; }
-- QDialog#VoucherTypeMaster QFrame#vtInherited { background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#VoucherTypeMaster QFrame#vtInherited QLabel { background: transparent; }
-- QDialog#VoucherTypeMaster QLabel#lblInherited { color: {{text}}; }
-- QDialog#VoucherTypeMaster QLabel#lblInheritedTally { color: {{text.muted}}; }
--
-- /* 6. the footer */
-- QDialog#VoucherTypeMaster QPushButton#btnCancel { background: {{surface}}; color: {{text}}; border: 1px solid {{border}};
--     border-radius: 4px; padding: 6px 14px; font-weight: 600; }
-- QDialog#VoucherTypeMaster QPushButton#btnCancel:disabled,
-- QDialog#VoucherTypeMaster QPushButton#btnSave:disabled { color: {{text.muted}}; background: {{surface.alt}}; border: 1px solid {{border}}; }
--
-- /* 7. the Sales Bill's Voucher Type pick (C1): before Bill No; a lock once the bill has its number */
-- QDialog#SaleBillEntry QComboBox#cboVchrType QAbstractItemView { background: {{surface}}; color: {{text}}; font-size: 12px;
--     selection-background-color: {{primary.soft}}; selection-color: {{text}}; }
-- QDialog#SaleBillEntry QComboBox#cboVchrType QHeaderView::section { background: {{surface.alt}}; color: {{text.muted}};
--     font-size: 11px; font-weight: 600; border: none; border-bottom: 1px solid {{border}}; padding: 3px 6px; }
-- QDialog#SaleBillEntry QLineEdit#txtVchrTypeLocked { background: {{surface.alt}}; color: {{text.muted}}; }
-- QDialog#SaleBillEntry QComboBox#cboVchrType QTableView::item:selected { background: {{primary.soft}}; color: {{text}}; }
--
-- /* ═══ Delivery tracking phase 1 — Delivery Note / Gate Pass (305), its popups, and the delivery parts of other screens ═══
--    ═══ v66 (2026-11-17): was the draft block-delivery-1115.qss (qt-screen, 2026-11-15), at the END of the template, after
--    the Voucher Types block (block-voucher-types-1115.qss). Plan: sales/plan-delivery-tracking-p1-2026-11-15.md §9 +
--    addendum-1 §6.4. Mockups: sales/delivery_note_ui_mockup_v1.png, delivery_addendum_ui_mockup_v1.png (A).
--    TOKENS ONLY. v65 had no rule for these objectNames, so each block styles its whole screen, in the shape
--    of the Sale Return v5 block.
--
--    Code sets (nothing here is in code):
--      DeliveryNoteEntry
--        QLabel#lblStatus            nexTone = draft | posted | cancelled
--        QLabel#lblLastScan          nexTone = success | danger         (the scan bar's LAST SCAN line, decision 50)
--        QProgressBar#barLoad, QLabel#lblLoadKg, QLabel#lblLoadPercent
--                                    nexTone = success | warning | danger (vehicle load: green / amber > 90 % / red > 100 %)
--        QLabel#lblPostedHint        nexTone = warning (a goods back happened) | danger (cancelled)
--        QLabel#lblPostedBillStatus  nexTone = delivered | part | pending | returned | na   (THE BILLS NOW, panel B)
--        QFrame#billChip > QLabel#billChipText + QToolButton#billChipRemove   (BILLS ON THIS NOTE, callout 7; built in code)
--      Painted from the theme tokens by DeliveryNoteDelegate (no QSS reaches a painted cell): the bill bands (surface.alt,
--      the text in DeliveryNoteGrid's qproperty-strongWeight, section 6), the boxed Give now (primary / danger edge), the info chips (danger ONLY n LEFT, warning LOT SWAP /
--      OTHER GODOWN, info n CAME BACK, muted n ON SHELF · LATER), the muted "Not on this note" rows.
--    Sections:
--      1. 305: the screen, title, pill, the toolbar
--      2. 305: the SCAN bar
--      3. 305: the posted view (panel B)
--      4. 305: THE NOTE fields, the Mode segmented buttons, the bill chips
--      5. 305: the VEHICLE LOAD card
--      6. 305: hints, the button row, the line grid's band weight
--      7. 305 popups: F4 pendings (C1), Goods back (addendum A) ═══ */
--
-- /* 1. 305: the screen */
-- QDialog#DeliveryNoteEntry,
-- QWidget QDialog#DeliveryNoteEntry { background-color: {{surface}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblFormTitle { font-size: 20px; font-weight: bold; color: {{text}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblSubtitle { color: {{text.muted}}; font-size: 12px; }
-- QDialog#DeliveryNoteEntry QLabel#lblStatus { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: {{warning}}; background: {{warning.bg}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblStatus[nexTone="draft"] { color: {{warning}}; background: {{warning.bg}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblStatus[nexTone="posted"] { color: {{success}}; background: {{success.bg}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblStatus[nexTone="cancelled"] { color: {{danger}}; background: {{danger.bg}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblGoodsBackChip { font-size: 10px; font-weight: bold; padding: 3px 10px; border-radius: 10px; color: {{info}}; background: {{info.bg}}; border: 1px solid {{info}}; }
-- QDialog#DeliveryNoteEntry QFrame#frameToolbar QPushButton { padding: 5px 12px; border: 1px solid {{border}}; border-radius: 6px; background: {{surface}}; color: {{text}}; }
-- QDialog#DeliveryNoteEntry QFrame#frameToolbar QPushButton:hover { background: {{surface.alt}}; }
-- QDialog#DeliveryNoteEntry QFrame#frameToolbar QPushButton:disabled { color: {{text.muted}}; background: {{surface.alt}}; border: 1px solid {{surface.alt}}; }
--
-- /* 2. 305: the SCAN bar (callout 3) */
-- QDialog#DeliveryNoteEntry QFrame#frameScan { background: {{primary.softer}}; border: 2px solid {{primary}}; border-radius: 6px; }
-- QDialog#DeliveryNoteEntry QFrame#frameScan QLabel { background: transparent; }
-- QDialog#DeliveryNoteEntry QLabel#lblScanCaption,
-- QDialog#DeliveryNoteEntry QLabel#lblLastScanCaption { color: {{primary}}; font-weight: bold; font-size: 11px; }
-- QDialog#DeliveryNoteEntry QLabel#lblScanDevice,
-- QDialog#DeliveryNoteEntry QLabel#lblScanHint,
-- QDialog#DeliveryNoteEntry QLabel#lblScanRules { color: {{text.muted}}; font-size: 10px; }
-- QDialog#DeliveryNoteEntry QLineEdit#txtScan { min-height: 26px; padding: 2px 8px; border: 1px solid {{primary}}; border-radius: 4px; background: {{surface}}; font-size: 13px; }
-- QDialog#DeliveryNoteEntry QLabel#lblLastScan { font-weight: bold; color: {{text}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblLastScan[nexTone="success"] { color: {{success}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblLastScan[nexTone="danger"] { color: {{danger}}; }
--
-- /* 3. 305: the posted view (panel B) */
-- QDialog#DeliveryNoteEntry QFrame#framePosted { background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#DeliveryNoteEntry QFrame#framePosted QLabel { background: transparent; color: {{text}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblPostedHead { font-weight: bold; }
-- QDialog#DeliveryNoteEntry QLabel#lblPostedLine,
-- QDialog#DeliveryNoteEntry QLabel#lblPostedHint { color: {{text.muted}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblPostedHint[nexTone="warning"] { color: {{warning}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblPostedHint[nexTone="danger"] { color: {{danger}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblPostedBillsCaption { color: {{text.muted}}; font-size: 11px; font-weight: bold; }
-- QDialog#DeliveryNoteEntry QLabel#lblPostedBillNo { font-weight: bold; }
-- QDialog#DeliveryNoteEntry QLabel#lblPostedBillCust,
-- QDialog#DeliveryNoteEntry QLabel#lblPostedBillLeft { color: {{text.muted}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblPostedBillStatus { font-size: 10px; font-weight: bold; padding: 2px 8px; border-radius: 8px; color: {{text.muted}}; background: {{surface}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblPostedBillStatus[nexTone="delivered"] { color: {{success}}; background: {{success.bg}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblPostedBillStatus[nexTone="part"] { color: {{info}}; background: {{info.bg}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblPostedBillStatus[nexTone="pending"] { color: {{warning}}; background: {{warning.bg}}; }
--
-- /* 4. 305: THE NOTE, Mode, the bill chips */
-- QDialog#DeliveryNoteEntry QLabel#lblNoteSection,
-- QDialog#DeliveryNoteEntry QLabel#lblBillsCaption { color: {{primary}}; font-weight: bold; font-size: 12px; }
-- QDialog#DeliveryNoteEntry QLabel#lblNoteHint { color: {{text.muted}}; font-family: monospace; font-size: 10px; }
-- QDialog#DeliveryNoteEntry QLabel[cap="true"] { color: {{text.muted}}; }
-- QDialog#DeliveryNoteEntry QLineEdit:read-only { background: {{surface.alt}}; color: {{text.muted}}; }
-- QDialog#DeliveryNoteEntry QLineEdit:disabled,
-- QDialog#DeliveryNoteEntry QComboBox:disabled { background-color: {{surface.alt}}; color: {{text.muted}}; }
-- QDialog#DeliveryNoteEntry QFrame#frameMode QPushButton { padding: 4px 14px; border: 1px solid {{border}}; background: {{surface}}; color: {{text}}; font-weight: bold; border-radius: 0px; }
-- QDialog#DeliveryNoteEntry QFrame#frameMode QPushButton#btnModeSelf { border-top-left-radius: 4px; border-bottom-left-radius: 4px; }
-- QDialog#DeliveryNoteEntry QFrame#frameMode QPushButton#btnModeTransporter { border-top-right-radius: 4px; border-bottom-right-radius: 4px; }
-- QDialog#DeliveryNoteEntry QFrame#frameMode QPushButton:checked { background: {{primary}}; color: {{on.primary}}; border: 1px solid {{primary}}; }
-- QDialog#DeliveryNoteEntry QFrame#frameMode QPushButton:disabled { color: {{text.muted}}; }
-- QDialog#DeliveryNoteEntry QFrame#frameMode QPushButton:checked:disabled { background: {{primary.soft}}; color: {{primary}}; }
-- QDialog#DeliveryNoteEntry NexDropdownMulti QFrame#nexTokenFrame { border: 1px solid {{border}}; border-radius: 4px; background: {{surface}}; }
-- /* v66 (2026-11-17): :disabled on the FRAME, which is disabled with its NexDropdownMulti (setEnabled(edit)): Qt drops a
--    pseudo-state on an ANCESTOR selector, so the draft's "NexDropdownMulti:disabled QFrame#nexTokenFrame" matched always
--    and greyed the Loadman box while it was editable (the Delivery Challan block's fix, qt-screen 11-16) */
-- QDialog#DeliveryNoteEntry NexDropdownMulti QFrame#nexTokenFrame:disabled { background: {{surface.alt}}; }
-- QDialog#DeliveryNoteEntry QFrame#nexTokenFrame QLineEdit { background: transparent; border: none; min-width: 24px; max-width: 48px; }
-- QDialog#DeliveryNoteEntry QFrame#nexChip { background: {{danger.bg}}; border: 1px solid {{border}}; border-radius: 10px; }
-- QDialog#DeliveryNoteEntry QFrame#nexChip QLabel { color: {{danger}}; }
-- QDialog#DeliveryNoteEntry QFrame#billChip { background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 12px; }
-- QDialog#DeliveryNoteEntry QFrame#billChip QLabel#billChipText { background: transparent; color: {{text}}; }
-- QDialog#DeliveryNoteEntry QFrame#billChip QToolButton#billChipRemove { border: none; background: transparent; color: {{text.muted}}; font-weight: bold; padding: 0px 4px; }
-- QDialog#DeliveryNoteEntry QFrame#billChip QToolButton#billChipRemove:hover { color: {{danger}}; }
-- QDialog#DeliveryNoteEntry QPushButton#btnAddBill { padding: 4px 14px; border: 1px solid {{border}}; border-radius: 6px; background: {{surface}}; }
--
-- /* 5. 305: the VEHICLE LOAD card (callout 12) */
-- QDialog#DeliveryNoteEntry QLabel#lblLoadCaption { color: {{primary}}; font-weight: bold; font-size: 12px; }
-- QDialog#DeliveryNoteEntry QLabel#lblLoadLive { color: {{text.muted}}; font-family: monospace; font-size: 10px; }
-- QDialog#DeliveryNoteEntry QFrame#frameLoadCard { background: {{surface}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#DeliveryNoteEntry QFrame#frameLoadCard QLabel { background: transparent; color: {{text}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblLoadVehicle { font-weight: bold; }
-- QDialog#DeliveryNoteEntry QLabel#lblLoadType,
-- QDialog#DeliveryNoteEntry QLabel#lblLoadCapacity,
-- QDialog#DeliveryNoteEntry QLabel#lblLoadOf,
-- QDialog#DeliveryNoteEntry QLabel#lblLoadAmber,
-- QDialog#DeliveryNoteEntry QLabel#lblLoadNote { color: {{text.muted}}; font-size: 11px; }
-- QDialog#DeliveryNoteEntry QLabel#lblLoadKg { font-size: 22px; font-weight: bold; color: {{text}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblLoadKg[nexTone="success"] { color: {{success}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblLoadKg[nexTone="warning"] { color: {{warning}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblLoadKg[nexTone="danger"] { color: {{danger}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblLoadPercent { font-size: 11px; color: {{text.muted}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblLoadPercent[nexTone="warning"] { color: {{warning}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblLoadPercent[nexTone="danger"] { color: {{danger}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblLoadPercent[nexTone="success"] { color: {{success}}; }
-- QDialog#DeliveryNoteEntry QProgressBar#barLoad { border: none; border-radius: 4px; background: {{surface.alt}}; min-height: 8px; max-height: 8px; }
-- QDialog#DeliveryNoteEntry QProgressBar#barLoad::chunk { border-radius: 4px; background: {{text.muted}}; }
-- QDialog#DeliveryNoteEntry QProgressBar#barLoad[nexTone="success"]::chunk { background: {{success}}; }
-- QDialog#DeliveryNoteEntry QProgressBar#barLoad[nexTone="warning"]::chunk { background: {{warning}}; }
-- QDialog#DeliveryNoteEntry QProgressBar#barLoad[nexTone="danger"]::chunk { background: {{danger}}; }
-- QDialog#DeliveryNoteEntry QFrame#frameLoadCard QLabel[cap="true"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#DeliveryNoteEntry QPushButton#btnRouteOrder:disabled { color: {{text.muted}}; background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 6px; }
--
-- /* 6. 305: hints and the button row */
-- QDialog#DeliveryNoteEntry QLabel#lblGridHint,
-- QDialog#DeliveryNoteEntry QLabel#lblKeysHint { color: {{text.muted}}; font-size: 11px; }
-- QDialog#DeliveryNoteEntry QFrame#frameButtons { background: {{surface}}; border-top: 1px solid {{border}}; }
-- QDialog#DeliveryNoteEntry QPushButton#btnGoodsBack:enabled { border: 2px solid {{primary}}; color: {{primary}}; font-weight: bold; }
-- /*    the line grid (DeliveryNoteGrid = tblLines): the bill bands' weight, which DeliveryNoteDelegate paints with
--       (review N9, 2026-11-16: no weight in code; unset = the cell's own font, so the bands stay plain until this is live) */
-- QDialog#DeliveryNoteEntry DeliveryNoteGrid#tblLines { qproperty-strongWeight: 700; }
--
-- /* 7. 305 popups: F4 pendings (C1), Goods back (addendum A) */
-- QDialog#DeliveryNotePickDialog,
-- QDialog#DeliveryGoodsBackDialog { background-color: {{surface}}; }
-- QDialog#DeliveryNotePickDialog QLabel#lblPickTitle,
-- QDialog#DeliveryGoodsBackDialog QLabel#lblGbTitle { color: {{primary}}; font-weight: bold; font-size: 13px; }
-- QDialog#DeliveryNotePickDialog QLabel#lblPickSub,
-- QDialog#DeliveryNotePickDialog QLabel#lblPickHint,
-- QDialog#DeliveryGoodsBackDialog QLabel#lblGbSub,
-- QDialog#DeliveryGoodsBackDialog QLabel#lblGbKeys,
-- QDialog#DeliveryGoodsBackDialog QLabel#lblGbNote { color: {{text.muted}}; font-size: 11px; }
-- QDialog#DeliveryGoodsBackDialog QLabel#lblGbHint { color: {{text}}; }
-- QDialog#DeliveryGoodsBackDialog QLabel[cap="true"] { color: {{text.muted}}; }
-- QDialog#DeliveryGoodsBackDialog QLineEdit:read-only { background: {{surface.alt}}; color: {{text.muted}}; }
-- QDialog#DeliveryGoodsBackDialog QLineEdit#txtGoodsBackReason { border: 1px solid {{primary}}; }
-- QDialog#DeliveryGoodsBackDialog QFrame#frameGoodsBackEffect { background: {{primary.softer}}; border: 1px solid {{primary.soft.border}}; border-radius: 6px; }
-- QDialog#DeliveryGoodsBackDialog QFrame#frameGoodsBackEffect QLabel { background: transparent; color: {{text}}; }
-- QDialog#DeliveryGoodsBackDialog QLabel#lblEffectTitle { color: {{primary}}; font-weight: bold; font-size: 11px; }
-- QDialog#DeliveryNoteEntry QLabel#lblPostedBack { font-weight: bold; }
-- QDialog#DeliveryNoteEntry QLabel#lblPostedBack[nexTone="warning"] { color: {{warning}}; }
-- QDialog#DeliveryNoteEntry QLabel#lblPostedBack[nexTone="danger"] { color: {{danger}}; }
--
-- /* ═══ 8. Pending Deliveries (304) — mockup delivery_pending_ui_mockup_v1.png ("same desk look as Sales Order Management")
--    Code sets: QFrame#frameTile0..3 nexTone = new | amber | old | dc, nexActive = true | false (a clicked tile filters);
--    QLabel#lblLegendNa..Delivered nexTone = na | pending | part | out | delivered; the ticked totals nexTone = danger;
--    the popups' QLabel#lblModeChip nexTone = pickup | dispatch. Painted from tokens by PurchaseInvoiceDelegate: the Mode /
--    Status chips (success PICKUP, info DISPATCH / PART, warning PENDING, muted DC), Days danger (old) / warning (amber),
--    Godowns warning (two godowns), the challan band and DC rows in info (the token set has no violet). ═══ */
-- QDialog#PendingDeliveriesEntry,
-- QWidget QDialog#PendingDeliveriesEntry { background-color: {{surface}}; }
-- QDialog#PendingDeliveriesEntry QLabel#lblFormTitle { font-size: 20px; font-weight: bold; color: {{text}}; }
-- QDialog#PendingDeliveriesEntry QLabel#lblSubtitle { color: {{text.muted}}; font-size: 12px; }
-- QDialog#PendingDeliveriesEntry QLabel#lblPill { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: {{warning}}; background: {{warning.bg}}; }
-- QDialog#PendingDeliveriesEntry QPushButton#btnTabBills,
-- QDialog#PendingDeliveriesEntry QPushButton#btnTabItems { border: none; border-bottom: 2px solid transparent; background: transparent; padding: 6px 14px; font-weight: bold; color: {{text.muted}}; }
-- QDialog#PendingDeliveriesEntry QPushButton#btnTabBills:checked,
-- QDialog#PendingDeliveriesEntry QPushButton#btnTabItems:checked { color: {{primary}}; border-bottom: 2px solid {{primary}}; }
-- QDialog#PendingDeliveriesEntry QLabel#lblBeatsCaption,
-- QDialog#PendingDeliveriesEntry QLabel#lblStatusCaption,
-- QDialog#PendingDeliveriesEntry QLabel#lblLinesCaption { color: {{primary}}; font-weight: bold; font-size: 12px; }
-- QDialog#PendingDeliveriesEntry QLabel#lblBeatsSub,
-- QDialog#PendingDeliveriesEntry QLabel#lblStatusSub,
-- QDialog#PendingDeliveriesEntry QLabel#lblLinesSub { color: {{text.muted}}; font-family: monospace; font-size: 10px; }
-- QDialog#PendingDeliveriesEntry QLabel#lblBeatsHint,
-- QDialog#PendingDeliveriesEntry QLabel#lblStatusNote,
-- QDialog#PendingDeliveriesEntry QLabel#lblBillsHint,
-- QDialog#PendingDeliveriesEntry QLabel#lblItemsHint,
-- QDialog#PendingDeliveriesEntry QLabel#lblKeysHint { color: {{text.muted}}; font-size: 11px; }
-- QDialog#PendingDeliveriesEntry QTreeWidget#treeBeats { border: 1px solid {{border}}; background: {{surface}}; }
-- /*    the BEATS tree is a SaleOrderDeskBeats (the Sales Order desk's): a city row's weight (review N9, 2026-11-16: no
--       weight in code; unset = the tree's own font, so the cities stay plain until this is live). No cityRowBg: 304's
--       city rows keep the tree's own fill. */
-- QDialog#PendingDeliveriesEntry SaleOrderDeskBeats#treeBeats { qproperty-cityWeight: 700; }
-- QDialog#PendingDeliveriesEntry QFrame#frameBeatTotal { background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 4px; }
-- QDialog#PendingDeliveriesEntry QFrame#frameBeatTotal QLabel { background: transparent; font-weight: bold; color: {{text}}; }
-- QDialog#PendingDeliveriesEntry QFrame#frameBeatTotal QLabel#lblBeatTotalCap { color: {{text.muted}}; font-weight: normal; }
-- QDialog#PendingDeliveriesEntry QLabel[nexTone="na"],
-- QDialog#PendingDeliveriesEntry QLabel[nexTone="out"] { font-size: 9px; font-weight: bold; padding: 2px 6px; border-radius: 7px; color: {{text.muted}}; background: {{surface.alt}}; }
-- QDialog#PendingDeliveriesEntry QLabel[nexTone="pending"] { font-size: 9px; font-weight: bold; padding: 2px 6px; border-radius: 7px; color: {{warning}}; background: {{warning.bg}}; }
-- QDialog#PendingDeliveriesEntry QLabel[nexTone="part"] { font-size: 9px; font-weight: bold; padding: 2px 6px; border-radius: 7px; color: {{info}}; background: {{info.bg}}; }
-- QDialog#PendingDeliveriesEntry QLabel[nexTone="delivered"] { font-size: 9px; font-weight: bold; padding: 2px 6px; border-radius: 7px; color: {{success}}; background: {{success.bg}}; }
-- QDialog#PendingDeliveriesEntry QLabel#lblLegendTextOut { color: {{text.muted}}; }
-- QDialog#PendingDeliveriesEntry QFrame#frameFilters { background: {{surface}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#PendingDeliveriesEntry QFrame#frameFilters QLabel[cap="true"] { color: {{text.muted}}; font-size: 11px; background: transparent; }
-- /* v83: no transparent background on a check box: it hides the box outline */
-- QDialog#PendingDeliveriesEntry QFrame#frameFilters QCheckBox { color: {{text}}; }
-- QDialog#PendingDeliveriesEntry QFrame[nexTone="new"],
-- QDialog#PendingDeliveriesEntry QFrame[nexTone="amber"],
-- QDialog#PendingDeliveriesEntry QFrame[nexTone="old"],
-- QDialog#PendingDeliveriesEntry QFrame[nexTone="dc"] { background: {{surface}}; border: 1px solid {{border}}; border-left: 4px solid {{text}}; border-radius: 6px; }
-- QDialog#PendingDeliveriesEntry QFrame[nexTone="amber"] { border-left: 4px solid {{warning}}; }
-- QDialog#PendingDeliveriesEntry QFrame[nexTone="old"] { border-left: 4px solid {{danger}}; }
-- QDialog#PendingDeliveriesEntry QFrame[nexTone="dc"] { border-left: 4px solid {{info}}; }
-- QDialog#PendingDeliveriesEntry QFrame[nexActive="true"] { background: {{primary.softer}}; border-top: 1px solid {{primary}}; border-right: 1px solid {{primary}}; border-bottom: 1px solid {{primary}}; }
-- QDialog#PendingDeliveriesEntry QFrame#frameTile0 QLabel,
-- QDialog#PendingDeliveriesEntry QFrame#frameTile1 QLabel,
-- QDialog#PendingDeliveriesEntry QFrame#frameTile2 QLabel,
-- QDialog#PendingDeliveriesEntry QFrame#frameTile3 QLabel { background: transparent; color: {{text.muted}}; font-size: 11px; }
-- QDialog#PendingDeliveriesEntry QFrame#frameTile0 QLabel#lblTile0Big { color: {{text}}; font-size: 20px; font-weight: bold; }
-- QDialog#PendingDeliveriesEntry QFrame#frameTile1 QLabel#lblTile1Big { color: {{warning}}; font-size: 20px; font-weight: bold; }
-- QDialog#PendingDeliveriesEntry QFrame#frameTile2 QLabel#lblTile2Big { color: {{danger}}; font-size: 20px; font-weight: bold; }
-- QDialog#PendingDeliveriesEntry QFrame#frameTile3 QLabel#lblTile3Big { color: {{info}}; font-size: 20px; font-weight: bold; }
-- QDialog#PendingDeliveriesEntry QFrame#frameTotals { background: {{surface}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#PendingDeliveriesEntry QFrame#frameTotals QLabel { background: transparent; color: {{text}}; font-weight: bold; }
-- QDialog#PendingDeliveriesEntry QFrame#frameTotals QLabel[cap="true"] { color: {{text.muted}}; font-weight: normal; font-size: 11px; }
-- QDialog#PendingDeliveriesEntry QFrame#frameTotals QLabel[nexTone="danger"] { color: {{danger}}; }
-- QDialog#PendingDeliveriesEntry QFrame#frameButtons { background: {{surface}}; }
-- QDialog#PendingDeliveriesEntry QFrame#frameButtons QPushButton:disabled { color: {{text.muted}}; }
-- QDialog#PendingGodownDialog,
-- QDialog#PendingModeDialog { background-color: {{surface}}; }
-- QDialog#PendingGodownDialog QLabel#lblAskTitle,
-- QDialog#PendingModeDialog QLabel#lblAskTitle { color: {{primary}}; font-weight: bold; font-size: 13px; }
-- QDialog#PendingGodownDialog QLabel#lblAskBody,
-- QDialog#PendingModeDialog QLabel#lblAskBody { color: {{text}}; }
-- QDialog#PendingModeDialog QLabel#lblAskSub { color: {{text.muted}}; font-size: 11px; }
-- QDialog#PendingModeDialog QLabel#lblModeChip { font-size: 10px; font-weight: bold; padding: 2px 8px; border-radius: 8px; }
-- QDialog#PendingModeDialog QLabel#lblModeChip[nexTone="pickup"] { color: {{success}}; background: {{success.bg}}; }
-- QDialog#PendingModeDialog QLabel#lblModeChip[nexTone="dispatch"] { color: {{info}}; background: {{info.bg}}; }
-- QDialog#PendingModeDialog QLineEdit#txtModeReason { border: 1px solid {{primary}}; }
--
-- /* ═══ 9. Godown Stock Position (306) — mockup delivery_godown_position_ui_mockup_v1.png
--    Code sets: QFrame#frameTile0..5 nexTone = physical | bnd | owned | reserved | short | challan; QLabel#lblTodayPill
--    nexTone = info; QLabel#lblTie nexTone = success | danger; NexTable#tblRows nexTone = stale (a filter changed, until Show).
--    Painted from tokens by PurchaseInvoiceDelegate: Billed not delivered warning (danger when over-given), Reserved success,
--    Free to sell danger below 0, On vehicle muted (phase 2), Challan out info (no violet token), a false tie danger. ═══ */
-- QDialog#GodownPositionEntry,
-- QWidget QDialog#GodownPositionEntry { background-color: {{surface}}; }
-- QDialog#GodownPositionEntry QLabel#lblFormTitle { font-size: 20px; font-weight: bold; color: {{text}}; }
-- QDialog#GodownPositionEntry QLabel#lblSubtitle { color: {{text.muted}}; font-size: 12px; }
-- QDialog#GodownPositionEntry QLabel#lblTodayPill { font-size: 11px; font-weight: bold; padding: 3px 10px; border-radius: 10px; color: {{info}}; background: {{info.bg}}; }
-- QDialog#GodownPositionEntry QLabel#lblAsOfPill { font-size: 11px; padding: 3px 10px; border-radius: 10px; color: {{text}}; background: {{surface.alt}}; }
-- QDialog#GodownPositionEntry QFrame#frameFilters { background: {{surface}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#GodownPositionEntry QFrame#frameFilters QLabel { background: transparent; }
-- QDialog#GodownPositionEntry QLabel[cap="true"] { color: {{text.muted}}; }
-- QDialog#GodownPositionEntry QLabel#lblFiltersCap { color: {{text.muted}}; font-size: 11px; font-weight: bold; }
-- QDialog#GodownPositionEntry QLabel#lblFilters { color: {{text}}; font-size: 11px; }
-- QDialog#GodownPositionEntry QLabel#lblFiltersHint { color: {{text.muted}}; font-size: 11px; }
-- QDialog#GodownPositionEntry QLabel#lblStale { color: {{warning}}; background: {{warning.bg}}; border: 1px solid {{warning}}; border-radius: 4px; padding: 4px 10px; font-weight: bold; }
-- QDialog#GodownPositionEntry NexTable#tblRows[nexTone="stale"] { color: {{text.muted}}; }
-- QDialog#GodownPositionEntry QFrame[nexTone="physical"],
-- QDialog#GodownPositionEntry QFrame[nexTone="bnd"],
-- QDialog#GodownPositionEntry QFrame[nexTone="owned"],
-- QDialog#GodownPositionEntry QFrame[nexTone="reserved"],
-- QDialog#GodownPositionEntry QFrame[nexTone="short"],
-- QDialog#GodownPositionEntry QFrame[nexTone="challan"] { background: {{surface}}; border: 1px solid {{border}}; border-left: 4px solid {{text}}; border-radius: 6px; }
-- QDialog#GodownPositionEntry QFrame[nexTone="bnd"] { border-left: 4px solid {{warning}}; }
-- QDialog#GodownPositionEntry QFrame[nexTone="reserved"] { border-left: 4px solid {{success}}; }
-- QDialog#GodownPositionEntry QFrame[nexTone="short"] { border-left: 4px solid {{danger}}; }
-- QDialog#GodownPositionEntry QFrame[nexTone="challan"] { border-left: 4px solid {{info}}; }
-- QDialog#GodownPositionEntry QFrame[nexTone] QLabel { background: transparent; color: {{text.muted}}; font-size: 11px; }
-- QDialog#GodownPositionEntry QFrame#frameTile0 QLabel#lblTile0Big,
-- QDialog#GodownPositionEntry QFrame#frameTile2 QLabel#lblTile2Big { color: {{text}}; font-size: 20px; font-weight: bold; }
-- QDialog#GodownPositionEntry QFrame#frameTile1 QLabel#lblTile1Big { color: {{warning}}; font-size: 20px; font-weight: bold; }
-- QDialog#GodownPositionEntry QFrame#frameTile3 QLabel#lblTile3Big { color: {{success}}; font-size: 20px; font-weight: bold; }
-- QDialog#GodownPositionEntry QFrame#frameTile4 QLabel#lblTile4Big { color: {{danger}}; font-size: 20px; font-weight: bold; }
-- QDialog#GodownPositionEntry QFrame#frameTile5 QLabel#lblTile5Big { color: {{info}}; font-size: 20px; font-weight: bold; }
-- QDialog#GodownPositionEntry QLabel#lblGridCaption,
-- QDialog#GodownPositionEntry QLabel#lblBehindCaption,
-- QDialog#GodownPositionEntry QLabel#lblSumCaption { color: {{primary}}; font-weight: bold; font-size: 12px; }
-- QDialog#GodownPositionEntry QLabel#lblGridSub,
-- QDialog#GodownPositionEntry QLabel#lblBehindSub { color: {{text.muted}}; font-family: monospace; font-size: 10px; }
-- QDialog#GodownPositionEntry QLabel#lblTie { font-size: 11px; color: {{text.muted}}; }
-- QDialog#GodownPositionEntry QLabel#lblTie[nexTone="success"] { color: {{success}}; }
-- QDialog#GodownPositionEntry QLabel#lblTie[nexTone="danger"] { color: {{danger}}; font-weight: bold; }
-- QDialog#GodownPositionEntry QLabel#lblBehindHint,
-- QDialog#GodownPositionEntry QLabel#lblKeysHint { color: {{text.muted}}; font-size: 11px; }
-- QDialog#GodownPositionEntry QFrame#frameSumCard { background: {{surface}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#GodownPositionEntry QFrame#frameSumCard QLabel { background: transparent; color: {{text}}; }
-- QDialog#GodownPositionEntry QLabel#lblSumBndCap,
-- QDialog#GodownPositionEntry QLabel#lblSumBnd { color: {{warning}}; }
-- QDialog#GodownPositionEntry QLabel#lblSumPhysicalCap { font-weight: bold; }
-- QDialog#GodownPositionEntry QLabel#lblSumPhysical { font-weight: bold; font-size: 16px; color: {{primary}}; }
-- QDialog#GodownPositionEntry QLabel#lblSumReservedCap,
-- QDialog#GodownPositionEntry QLabel#lblSumReserved { color: {{success}}; }
-- QDialog#GodownPositionEntry QLabel#lblSumFreeCap,
-- QDialog#GodownPositionEntry QLabel#lblSumFree { font-weight: bold; }
-- QDialog#GodownPositionEntry QLabel#lblByLotCap { color: {{text.muted}}; font-size: 11px; font-weight: bold; }
-- QDialog#GodownPositionEntry QFrame#frameButtons { background: {{surface}}; border-top: 1px solid {{border}}; }
-- QDialog#GodownPositionMore { background-color: {{surface}}; }
-- QDialog#GodownPositionMore QLabel#lblMoreTitle { color: {{primary}}; font-weight: bold; font-size: 13px; }
-- QDialog#GodownPositionMore QLabel[cap="true"] { color: {{text.muted}}; }
-- QDialog#GodownPositionMore QLabel#lblMoreNote { color: {{text.muted}}; font-size: 11px; }
--
-- /* ═══ 10. Sale Bill (12) — inset B: the Delivery mode row, the title chip, the DELIVERY box, the events popup.
--    Code sets: QPushButton#lblDeliveryChip nexTone = pending | part | delivered | returned | out
--    ("DELIVERY · PART  20 of 70 ›"; hidden for NA / Instant). The Quick-delivery tick is gone (Q21). ═══ */
-- QDialog#SaleBillEntry QPushButton#lblDeliveryChip { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: {{info}}; background: {{info.bg}}; border: 1px solid {{info}}; }
-- QDialog#SaleBillEntry QPushButton#lblDeliveryChip[nexTone="pending"] { color: {{warning}}; background: {{warning.bg}}; border: 1px solid {{warning}}; }
-- QDialog#SaleBillEntry QPushButton#lblDeliveryChip[nexTone="part"] { color: {{info}}; background: {{info.bg}}; border: 1px solid {{info}}; }
-- QDialog#SaleBillEntry QPushButton#lblDeliveryChip[nexTone="delivered"] { color: {{success}}; background: {{success.bg}}; border: 1px solid {{success}}; }
-- QDialog#SaleBillEntry QPushButton#lblDeliveryChip[nexTone="returned"] { color: {{text.muted}}; background: {{surface.alt}}; border: 1px solid {{border}}; }
-- QDialog#SaleBillEntry QPushButton#lblDeliveryChip:hover { background: {{surface.alt}}; }
-- QDialog#SaleBillEntry QLabel#lblDeliveryModeHint { color: {{text.muted}}; font-size: 11px; }
-- QDialog#SaleBillEntry QGroupBox#grpDeliveryBox { background: {{surface}}; border: 1px solid {{border}}; border-radius: 8px; }
-- QDialog#SaleBillEntry QGroupBox#grpDeliveryBox QLabel { color: {{text}}; font-weight: normal; }
-- QDialog#SaleBillEntry QGroupBox#grpDeliveryBox QLabel#lblDlvCaption { color: {{text.muted}}; font-weight: bold; font-size: 11px; }
-- QDialog#SaleBillEntry QGroupBox#grpDeliveryBox QLabel#lblDlvGivenCap,
-- QDialog#SaleBillEntry QGroupBox#grpDeliveryBox QLabel#lblDlvLeftCap,
-- QDialog#SaleBillEntry QGroupBox#grpDeliveryBox QLabel#lblDlvNextCap,
-- QDialog#SaleBillEntry QGroupBox#grpDeliveryBox QLabel#lblDlvStatusCap { color: {{text.muted}}; }
-- QDialog#SaleBillEntry QGroupBox#grpDeliveryBox QLabel#lblDlvStatus { color: {{text.muted}}; }
-- QDialog#BillDeliveriesDialog { background-color: {{surface}}; }
-- QDialog#BillDeliveriesDialog QLabel#lblDeliveriesTitle { color: {{primary}}; font-weight: bold; font-size: 13px; }
-- QDialog#BillDeliveriesDialog QLabel#lblDeliveriesHint { color: {{text.muted}}; font-size: 11px; }
--
-- /* ═══ 11. Physical Stock (45) — addendum B: the "this line" card (callout 14) and the totals' Not delivered.
--    Code sets nothing new; the columns are ui_table 28 clm 30–32 (Shelf counted is the one typed cell). ═══ */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#PhysicalStockEntry QFrame#frameLineInfo */
-- QDialog#PhysicalStockEntry QFrame#frameLineInfo QLabel { background: transparent; color: {{text}}; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#PhysicalStockEntry QLabel#lblLineInfoHead */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#PhysicalStockEntry QLabel#lblLineInfoPhysical */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#PhysicalStockEntry QLabel#lblLineInfoItem */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#PhysicalStockEntry QLabel#lblNotDelivered */
--
-- /* ═══ 12. Sale Return (13) — addendum C: the To give / Not taken columns are painted from tokens (info / danger /
--    muted); the facts strip gains "Delivery on {bill}" (cellFactDelivery), styled as its siblings. ═══ */
-- QDialog#SaleReturnEntry QFrame#frameServerFacts QLabel#lblFactDelivery { color: {{info}}; }
--
-- /* ═══ 13. Voucher Types (303) — inset C: the Delivery section (hdDelivery is a vtSection, lblDeliveryMode a
--    vtFieldLabel: the Voucher Types block styles both already). ═══ */
-- QDialog#VoucherTypeMaster QLabel#lblDeliveryHint { color: {{text.muted}}; }
-- QDialog#VoucherTypeMaster QComboBox#cboDeliveryMode { min-width: 160px; }
--
-- /* ═══ Delivery Challan (menu 182, written new) + Challan Return (menu 251, new) + their popups ═══
--    ═══ v66 (2026-11-17): was the draft block-dc-1116.qss (qt-screen, 2026-11-16), at the END of the template, after
--    the delivery block (block-delivery-1115.qss). Plan: sales/plan-dc-dc-return-2026-11-16.md §9. Mockups:
--    sales/dc_entry_ui_mockup_v2.png (A draft, B posted), dc_return_ui_mockup_v2.png (A, B), dc_insets_ui_mockup_v2.png
--    (A1 Convert purpose, B6 F4 pick).
--
--    REPLACES, NOT ADDS TO, the challan's old section: v65 (lines 1526–1590) styled the OLD delivery_challan_entry.ui
--    (pink #FBF2F2 surface, group boxes, frameHeader / frameHdrFields / frameQuick / frame_2 / frameTransport, lblDcRefno
--    …). The screen was written new on 2026-11-16 (NexERP 6101941) with the same class name (QDialog#DeliveryChallanEntry)
--    and NEW objectNames; v66 deleted that old section (v65 lines 1526–1591, with its blank line), so its pink surface
--    and group-box rules no longer sit under these.
--    QDialog#DcReturnEntry, DcConvertPurposeDialog, DcBillToDialog and DcReturnPickDialog had no rule in v65.
--
--    TOKENS ONLY, except the part-billed / hold purple (#6D28D9 on #EDE9FE), which the Sales Order desk (v62) and Sale
--    Return (v64) blocks already use: the token set has no purple.
--
--    Code sets (nothing here is in code):
--      DeliveryChallanEntry
--        QLabel#lblStatus      nexTone = draft | posted | cancelled | amending
--        QLabel#lblFulfil      nexTone = open | partial | billed | returned | closed | amber | red
--                              (amber / red = the challan's age, Q12, wins over the fulfilment)
--        QLabel#lblFactEway    nexTone = warning (an e-way bill is needed and the transport is missing) | success | ''
--        QLabel#lblSideLoad, QProgressBar#barLoad
--                              nexTone = success | warning (> 90 %) | danger (> 100 %) | ''   (vehicle load, info only, Q8)
--        QPushButton#btnTakeBack, #btnBillIt
--                              nexTone = act while they can act (mockup B draws them red-bordered)
--      DcReturnEntry
--        QLabel#lblStatus      nexTone = draft | posted | cancelled
--        QLabel#lblFactChallan nexTone = warning (amber) | danger (red)        (the challan's age, Q12)
--        QLabel#lblFactBilled  nexTone = success · #lblFactOpen info · #lblFactDrafts warning · #lblFactWindow danger
--        QLabel#lblAfterReturn nexTone = info                                  ("dc00014 after this return: 1 Pkt open")
--      Painted from the theme tokens by the delegates (no QSS reaches a painted cell):
--        DeliveryChallanDelegate: the Src "SO" chip (info), the Stock SHORT chip (danger), Billed (success), Open (info),
--          the line Status chip (PARTIAL info / BILLED success / RETURNED warning / CLOSED muted), "—" muted on a draft;
--        DcReturnDelegate (PurchaseInvoiceDelegate hooks): the Bucket chip (SALEABLE success / DAMAGED danger / EXPIRED
--          warning / QUARANTINE muted), the boxed Return now (primary edge, danger when over Open), Billed success,
--          Open info, "n ON OTHER DRAFTS" warning chip, the muted split rows and closed lines, the prompt row.
--    Sections:
--      1. 182: the screen, title, subtitle, the status and fulfilment pills
--      2. 182: the toolbar, its posted note
--      3. 182: THE CHALLAN / THE LINES headings, hints, captions, fields, chips
--      4. 182: the facts strip
--      5. 182: the totals card (challan value, money, side facts, vehicle load)
--      6. 182: USED ON, the why-grey line, the verb bar
--      7. 182 popups: Convert purpose (A1), Bill-to for this challan
--      8. 251: the screen, title, pill, toolbar, posted note
--      9. 251: THE RETURN / THE LINES, captions, fields, the challan facts strip
--     10. 251: the cost-back card, the verb note, the verb bar
--     11. 251 popup: Pick the challan (B6) ═══ */
--
-- /* 1. 182: the screen */
-- QDialog#DeliveryChallanEntry,
-- QWidget QDialog#DeliveryChallanEntry { background-color: {{surface}}; }
-- QDialog#DeliveryChallanEntry QLabel#lblFormTitle { font-size: 20px; font-weight: bold; color: {{text}}; }
-- QDialog#DeliveryChallanEntry QLabel#lblSubtitle { color: {{text.muted}}; font-size: 12px; }
-- QDialog#DeliveryChallanEntry QLabel#lblStatus,
-- QDialog#DeliveryChallanEntry QLabel#lblFulfil { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: {{warning}}; background: {{warning.bg}}; }
-- QDialog#DeliveryChallanEntry QLabel#lblStatus[nexTone="draft"] { color: {{warning}}; background: {{warning.bg}}; }
-- QDialog#DeliveryChallanEntry QLabel#lblStatus[nexTone="posted"] { color: {{success}}; background: {{success.bg}}; }
-- QDialog#DeliveryChallanEntry QLabel#lblStatus[nexTone="cancelled"] { color: {{danger}}; background: {{danger.bg}}; }
-- QDialog#DeliveryChallanEntry QLabel#lblStatus[nexTone="amending"] { color: {{info}}; background: {{info.bg}}; }
-- QDialog#DeliveryChallanEntry QLabel#lblFulfil[nexTone="open"] { color: {{info}}; background: {{info.bg}}; }
-- QDialog#DeliveryChallanEntry QLabel#lblFulfil[nexTone="partial"] { color: #6D28D9; background: #EDE9FE; }
-- QDialog#DeliveryChallanEntry QLabel#lblFulfil[nexTone="billed"] { color: {{success}}; background: {{success.bg}}; }
-- QDialog#DeliveryChallanEntry QLabel#lblFulfil[nexTone="returned"] { color: {{warning}}; background: {{warning.bg}}; }
-- QDialog#DeliveryChallanEntry QLabel#lblFulfil[nexTone="closed"] { color: {{text.muted}}; background: {{surface.alt}}; }
-- QDialog#DeliveryChallanEntry QLabel#lblFulfil[nexTone="amber"] { color: {{warning}}; background: {{warning.bg}}; border: 1px solid {{warning}}; padding: 2px 11px; }
-- QDialog#DeliveryChallanEntry QLabel#lblFulfil[nexTone="red"] { color: {{danger}}; background: {{danger.bg}}; border: 1px solid {{danger}}; padding: 2px 11px; }
--
-- /* 2. 182: the toolbar (text buttons, a grey one's key does nothing) and the posted note under it */
-- QDialog#DeliveryChallanEntry QFrame#frameToolbar QPushButton { padding: 5px 12px; border: 1px solid {{border}}; border-radius: 6px; background: {{surface}}; color: {{text}}; }
-- QDialog#DeliveryChallanEntry QFrame#frameToolbar QPushButton:hover { background: {{surface.alt}}; }
-- QDialog#DeliveryChallanEntry QFrame#frameToolbar QPushButton:disabled { color: {{text.muted}}; background: {{surface.alt}}; border: 1px solid {{surface.alt}}; }
-- QDialog#DeliveryChallanEntry QFrame#frameToolbar QPushButton[nexTone="act"] { border: 1px solid {{danger}}; color: {{danger}}; font-weight: bold; }
-- QDialog#DeliveryChallanEntry QLabel#lblToolbarNote { color: {{text.muted}}; font-size: 11px; }
--
-- /* 3. 182: the sections, their hints, the captions and the fields */
-- QDialog#DeliveryChallanEntry QLabel#lblChallanSection,
-- QDialog#DeliveryChallanEntry QLabel#lblLinesSection { color: {{primary}}; font-weight: bold; font-size: 12px; }
-- QDialog#DeliveryChallanEntry QLabel#lblChallanHint,
-- QDialog#DeliveryChallanEntry QLabel#lblLinesHint,
-- QDialog#DeliveryChallanEntry QLabel#lblLineKeys { color: {{text.muted}}; font-family: monospace; font-size: 10px; }
-- QDialog#DeliveryChallanEntry QLabel[cap="true"] { color: {{text.muted}}; }
-- QDialog#DeliveryChallanEntry QLineEdit:read-only { background: {{surface.alt}}; color: {{text.muted}}; }
-- /* Ship to / Transport open the transport popup on a click: fields, not greyed read-only ones */
-- QDialog#DeliveryChallanEntry QLineEdit#txtShipTo:read-only,
-- QDialog#DeliveryChallanEntry QLineEdit#txtTransport:read-only { background: {{surface}}; color: {{text}}; }
-- QDialog#DeliveryChallanEntry QLineEdit:disabled,
-- QDialog#DeliveryChallanEntry QComboBox:disabled { background-color: {{surface.alt}}; color: {{text.muted}}; }
-- QDialog#DeliveryChallanEntry NexDropdownMulti QFrame#nexTokenFrame { border: 1px solid {{border}}; border-radius: 4px; background: {{surface}}; }
-- /* :disabled on the FRAME (it is disabled with its NexDropdownMulti): Qt drops a pseudo-state on an ANCESTOR selector, so
--    "NexDropdownMulti:disabled QFrame#nexTokenFrame" matched always and greyed an enabled box (qt-screen 11-16, measured) */
-- QDialog#DeliveryChallanEntry NexDropdownMulti QFrame#nexTokenFrame:disabled { background: {{surface.alt}}; }
-- QDialog#DeliveryChallanEntry QFrame#nexTokenFrame QLineEdit { background: transparent; border: none; min-width: 24px; max-width: 48px; }
-- /* Salesman / Loadman chips (Q9): red-tinted as the mockup; the first (the primary, ★) bordered */
-- QDialog#DeliveryChallanEntry QFrame#nexChip { background: {{danger.bg}}; border: 1px solid {{border}}; border-radius: 10px; }
-- QDialog#DeliveryChallanEntry QFrame#nexChip QLabel { color: {{danger}}; }
-- QDialog#DeliveryChallanEntry QFrame#nexChip QPushButton { color: {{danger}}; }
-- QDialog#DeliveryChallanEntry QFrame#nexChip[nexRole="primaryChip"] { border: 1px solid {{danger}}; }
--
-- /* 4. 182: the facts strip (one read: /bills/party-context) */
-- QDialog#DeliveryChallanEntry QFrame#frameFacts { background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#DeliveryChallanEntry QFrame#frameFacts QLabel { background: transparent; color: {{text}}; }
-- QDialog#DeliveryChallanEntry QLabel#lblFactBillToCap,
-- QDialog#DeliveryChallanEntry QLabel#lblFactAddressCap,
-- QDialog#DeliveryChallanEntry QLabel#lblFactOrdersCap,
-- QDialog#DeliveryChallanEntry QLabel#lblFactChallansCap,
-- QDialog#DeliveryChallanEntry QLabel#lblFactCreditCap,
-- QDialog#DeliveryChallanEntry QLabel#lblFactEwayCap { color: {{text.muted}}; font-size: 10px; font-weight: bold; }
-- QDialog#DeliveryChallanEntry QLabel#lblFactOrders,
-- QDialog#DeliveryChallanEntry QLabel#lblEditBillTo { color: {{info}}; }
-- QDialog#DeliveryChallanEntry QLabel#lblFactEway[nexTone="warning"] { color: {{warning}}; }
-- QDialog#DeliveryChallanEntry QLabel#lblFactEway[nexTone="success"] { color: {{success}}; }
--
-- /* 5. 182: the totals card */
-- QDialog#DeliveryChallanEntry QFrame#frameTotals { background: {{surface}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#DeliveryChallanEntry QFrame#frameTotals QLabel { background: transparent; color: {{text}}; }
-- QDialog#DeliveryChallanEntry QLabel#lblValueCaption { color: {{text.muted}}; font-size: 11px; font-weight: bold; }
-- QDialog#DeliveryChallanEntry QLabel#lblValue { font-size: 22px; font-weight: bold; color: {{text}}; }
-- QDialog#DeliveryChallanEntry QLabel#lblValueNote { color: {{text.muted}}; font-size: 10px; }
-- QDialog#DeliveryChallanEntry QFrame#frameTotals QLabel[cap="true"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#DeliveryChallanEntry QLabel#lblTotCost { font-weight: bold; }
-- QDialog#DeliveryChallanEntry QLabel#lblSideLoad[nexTone="success"] { color: {{success}}; }
-- QDialog#DeliveryChallanEntry QLabel#lblSideLoad[nexTone="warning"] { color: {{warning}}; }
-- QDialog#DeliveryChallanEntry QLabel#lblSideLoad[nexTone="danger"] { color: {{danger}}; }
-- QDialog#DeliveryChallanEntry QProgressBar#barLoad { border: none; border-radius: 4px; background: {{surface.alt}}; min-height: 8px; max-height: 8px; }
-- QDialog#DeliveryChallanEntry QProgressBar#barLoad::chunk { border-radius: 4px; background: {{text.muted}}; }
-- QDialog#DeliveryChallanEntry QProgressBar#barLoad[nexTone="success"]::chunk { background: {{success}}; }
-- QDialog#DeliveryChallanEntry QProgressBar#barLoad[nexTone="warning"]::chunk { background: {{warning}}; }
-- QDialog#DeliveryChallanEntry QProgressBar#barLoad[nexTone="danger"]::chunk { background: {{danger}}; }
--
-- /* 6. 182: USED ON, the why-grey line, the verb bar */
-- QDialog#DeliveryChallanEntry QLabel#lblUsedOnCaption { color: {{primary}}; font-weight: bold; font-size: 11px; }
-- QDialog#DeliveryChallanEntry QLabel#lblUsedOn { color: {{info}}; }
-- QDialog#DeliveryChallanEntry QLabel#lblWhyGrey { color: {{text.muted}}; font-size: 11px; }
-- QDialog#DeliveryChallanEntry QPushButton#btnNew,
-- QDialog#DeliveryChallanEntry QPushButton#btnSaveDraft,
-- QDialog#DeliveryChallanEntry QPushButton#btnEdit,
-- QDialog#DeliveryChallanEntry QPushButton#btnCancelDoc,
-- QDialog#DeliveryChallanEntry QPushButton#btnPrintDoc,
-- QDialog#DeliveryChallanEntry QPushButton#btnShowList,
-- QDialog#DeliveryChallanEntry QPushButton#btnClose { padding: 6px 14px; border: 1px solid {{border}}; border-radius: 6px; background: {{surface}}; color: {{text}}; }
-- QDialog#DeliveryChallanEntry QPushButton#btnPost { padding: 6px 16px; border: 1px solid {{primary}}; border-radius: 6px; background: {{primary}}; color: {{on.primary}}; font-weight: bold; }
-- QDialog#DeliveryChallanEntry QPushButton#btnNew:disabled,
-- QDialog#DeliveryChallanEntry QPushButton#btnSaveDraft:disabled,
-- QDialog#DeliveryChallanEntry QPushButton#btnEdit:disabled,
-- QDialog#DeliveryChallanEntry QPushButton#btnCancelDoc:disabled,
-- QDialog#DeliveryChallanEntry QPushButton#btnPrintDoc:disabled,
-- QDialog#DeliveryChallanEntry QPushButton#btnPost:disabled { color: {{text.muted}}; background: {{surface.alt}}; border: 1px solid {{surface.alt}}; }
--
-- /* 7. 182 popups: Convert purpose (insets A1), Bill-to for this challan */
-- QDialog#DcConvertPurposeDialog,
-- QDialog#DcBillToDialog { background-color: {{surface}}; }
-- QDialog#DcConvertPurposeDialog QLabel#lblConvertTitle,
-- QDialog#DcBillToDialog QLabel#lblBillToTitle { color: {{primary}}; font-weight: bold; font-size: 13px; }
-- QDialog#DcConvertPurposeDialog QLabel[cap="true"],
-- QDialog#DcBillToDialog QLabel[cap="true"] { color: {{text.muted}}; }
-- QDialog#DcConvertPurposeDialog QLineEdit:read-only { background: {{surface.alt}}; color: {{text.muted}}; }
-- QDialog#DcConvertPurposeDialog QLineEdit#txtRemark { border: 1px solid {{primary}}; border-radius: 4px; }
-- QDialog#DcConvertPurposeDialog QLabel#lblConvertNote,
-- QDialog#DcBillToDialog QLabel#lblBillToNote { color: {{text.muted}}; font-size: 11px; }
-- QDialog#DcConvertPurposeDialog QPushButton#btnConvert,
-- QDialog#DcBillToDialog QPushButton#btnUse { padding: 6px 16px; border: 1px solid {{primary}}; border-radius: 6px; background: {{primary}}; color: {{on.primary}}; font-weight: bold; }
-- QDialog#DcConvertPurposeDialog QPushButton#btnBack,
-- QDialog#DcBillToDialog QPushButton#btnBack,
-- QDialog#DcBillToDialog QPushButton#btnFromMaster { padding: 6px 14px; border: 1px solid {{border}}; border-radius: 6px; background: {{surface}}; color: {{text}}; }
--
-- /* 8. 251: the screen, title, pill, toolbar, posted note */
-- QDialog#DcReturnEntry,
-- QWidget QDialog#DcReturnEntry { background-color: {{surface}}; }
-- QDialog#DcReturnEntry QLabel#lblFormTitle { font-size: 20px; font-weight: bold; color: {{text}}; }
-- QDialog#DcReturnEntry QLabel#lblSubtitle { color: {{text.muted}}; font-size: 12px; }
-- QDialog#DcReturnEntry QLabel#lblStatus { font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px; color: {{warning}}; background: {{warning.bg}}; }
-- QDialog#DcReturnEntry QLabel#lblStatus[nexTone="draft"] { color: {{warning}}; background: {{warning.bg}}; }
-- QDialog#DcReturnEntry QLabel#lblStatus[nexTone="posted"] { color: {{success}}; background: {{success.bg}}; }
-- QDialog#DcReturnEntry QLabel#lblStatus[nexTone="cancelled"] { color: {{danger}}; background: {{danger.bg}}; }
-- QDialog#DcReturnEntry QFrame#frameToolbar QPushButton { padding: 5px 12px; border: 1px solid {{border}}; border-radius: 6px; background: {{surface}}; color: {{text}}; }
-- QDialog#DcReturnEntry QFrame#frameToolbar QPushButton:hover { background: {{surface.alt}}; }
-- QDialog#DcReturnEntry QFrame#frameToolbar QPushButton:disabled { color: {{text.muted}}; background: {{surface.alt}}; border: 1px solid {{surface.alt}}; }
-- QDialog#DcReturnEntry QLabel#lblPostedNote { color: {{text.muted}}; font-size: 11px; }
--
-- /* 9. 251: THE RETURN / THE LINES, the captions and fields, the challan facts strip */
-- QDialog#DcReturnEntry QLabel#lblReturnSection,
-- QDialog#DcReturnEntry QLabel#lblLinesSection { color: {{primary}}; font-weight: bold; font-size: 12px; }
-- QDialog#DcReturnEntry QLabel#lblReturnHint,
-- QDialog#DcReturnEntry QLabel#lblLinesHint,
-- QDialog#DcReturnEntry QLabel#lblLineKeys { color: {{text.muted}}; font-family: monospace; font-size: 10px; }
-- QDialog#DcReturnEntry QLabel[cap="true"] { color: {{text.muted}}; }
-- QDialog#DcReturnEntry QLineEdit:read-only { background: {{surface.alt}}; color: {{text.muted}}; }
-- /* Challan is a picker field (F4; a typed number + Enter); Transport opens its band on a click */
-- QDialog#DcReturnEntry QLineEdit#txtChallan { border: 1px solid {{primary}}; border-radius: 4px; }
-- QDialog#DcReturnEntry QLineEdit#txtChallan:read-only { background: {{surface}}; color: {{text}}; border: 1px solid {{border}}; }
-- QDialog#DcReturnEntry QLineEdit#txtTransport:read-only { background: {{surface}}; color: {{text}}; }
-- QDialog#DcReturnEntry QLineEdit:disabled,
-- QDialog#DcReturnEntry QComboBox:disabled { background-color: {{surface.alt}}; color: {{text.muted}}; }
-- QDialog#DcReturnEntry NexDropdownMulti QFrame#nexTokenFrame { border: 1px solid {{border}}; border-radius: 4px; background: {{surface}}; }
-- /* :disabled on the FRAME (it is disabled with its NexDropdownMulti): Qt drops a pseudo-state on an ANCESTOR selector, so
--    "NexDropdownMulti:disabled QFrame#nexTokenFrame" matched always and greyed an enabled box (qt-screen 11-16, measured) */
-- QDialog#DcReturnEntry NexDropdownMulti QFrame#nexTokenFrame:disabled { background: {{surface.alt}}; }
-- QDialog#DcReturnEntry QFrame#nexTokenFrame QLineEdit { background: transparent; border: none; min-width: 24px; max-width: 48px; }
-- QDialog#DcReturnEntry QFrame#nexChip { background: {{danger.bg}}; border: 1px solid {{border}}; border-radius: 10px; }
-- QDialog#DcReturnEntry QFrame#nexChip QLabel { color: {{danger}}; }
-- QDialog#DcReturnEntry QFrame#nexChip QPushButton { color: {{danger}}; }
-- QDialog#DcReturnEntry QCheckBox#chkShowClosed { color: {{text}}; spacing: 6px; }
-- QDialog#DcReturnEntry QFrame#frameFacts { background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#DcReturnEntry QFrame#frameFacts QLabel { background: transparent; color: {{text}}; }
-- QDialog#DcReturnEntry QLabel#lblFactChallanCap,
-- QDialog#DcReturnEntry QLabel#lblFactSentCap,
-- QDialog#DcReturnEntry QLabel#lblFactBilledCap,
-- QDialog#DcReturnEntry QLabel#lblFactReturnedCap,
-- QDialog#DcReturnEntry QLabel#lblFactOpenCap,
-- QDialog#DcReturnEntry QLabel#lblFactDraftsCap,
-- QDialog#DcReturnEntry QLabel#lblFactWindowCap { color: {{text.muted}}; font-size: 10px; font-weight: bold; }
-- QDialog#DcReturnEntry QLabel#lblFactChallan[nexTone="warning"] { color: {{warning}}; }
-- QDialog#DcReturnEntry QLabel#lblFactChallan[nexTone="danger"],
-- QDialog#DcReturnEntry QLabel#lblFactWindow[nexTone="danger"] { color: {{danger}}; }
-- QDialog#DcReturnEntry QLabel#lblFactBilled[nexTone="success"] { color: {{success}}; }
-- QDialog#DcReturnEntry QLabel#lblFactOpen[nexTone="info"] { color: #6D28D9; }
-- QDialog#DcReturnEntry QLabel#lblFactDrafts[nexTone="warning"] { color: {{warning}}; }
-- QDialog#DcReturnEntry QLabel#lblFactWindow { color: {{text.muted}}; }
--
-- /* 10. 251: the cost-back card, the verb note, the verb bar */
-- QDialog#DcReturnEntry QFrame#frameCard { background: {{surface}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#DcReturnEntry QFrame#frameCard QLabel { background: transparent; color: {{text}}; }
-- QDialog#DcReturnEntry QLabel#lblCostCaption { color: {{text.muted}}; font-size: 11px; font-weight: bold; }
-- QDialog#DcReturnEntry QLabel#lblCostBack { font-size: 22px; font-weight: bold; color: #6D28D9; }
-- QDialog#DcReturnEntry QLabel#lblCostNote { color: {{text.muted}}; font-size: 10px; }
-- QDialog#DcReturnEntry QFrame#frameCard QLabel[cap="true"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#DcReturnEntry QLabel#lblAfterReturn[nexTone="info"] { color: #6D28D9; font-weight: bold; }
-- QDialog#DcReturnEntry QLabel#lblVerbNote { color: {{text.muted}}; font-size: 11px; }
-- QDialog#DcReturnEntry QPushButton#btnNew,
-- QDialog#DcReturnEntry QPushButton#btnSaveDraft,
-- QDialog#DcReturnEntry QPushButton#btnEdit,
-- QDialog#DcReturnEntry QPushButton#btnCancelDoc,
-- QDialog#DcReturnEntry QPushButton#btnShowList,
-- QDialog#DcReturnEntry QPushButton#btnClose { padding: 6px 14px; border: 1px solid {{border}}; border-radius: 6px; background: {{surface}}; color: {{text}}; }
-- QDialog#DcReturnEntry QPushButton#btnPost { padding: 6px 16px; border: 1px solid {{primary}}; border-radius: 6px; background: {{primary}}; color: {{on.primary}}; font-weight: bold; }
-- QDialog#DcReturnEntry QPushButton#btnNew:disabled,
-- QDialog#DcReturnEntry QPushButton#btnSaveDraft:disabled,
-- QDialog#DcReturnEntry QPushButton#btnEdit:disabled,
-- QDialog#DcReturnEntry QPushButton#btnCancelDoc:disabled,
-- QDialog#DcReturnEntry QPushButton#btnPost:disabled { color: {{text.muted}}; background: {{surface.alt}}; border: 1px solid {{surface.alt}}; }
--
-- /* 11. 251 popup: Pick the challan (insets B6) */
-- QDialog#DcReturnPickDialog { background-color: {{surface}}; }
-- QDialog#DcReturnPickDialog QLabel#lblPickTitle { color: {{primary}}; font-weight: bold; font-size: 13px; }
-- QDialog#DcReturnPickDialog QLabel#lblPickSub,
-- QDialog#DcReturnPickDialog QLabel#lblPickHint { color: {{text.muted}}; font-size: 11px; }
-- QDialog#DcReturnPickDialog QLabel[cap="true"] { color: {{text.muted}}; }
-- QDialog#DcReturnPickDialog QPushButton#btnPick { padding: 6px 16px; border: 1px solid {{primary}}; border-radius: 6px; background: {{primary}}; color: {{on.primary}}; font-weight: bold; }
-- QDialog#DcReturnPickDialog QPushButton#btnPick:disabled { color: {{text.muted}}; background: {{surface.alt}}; border: 1px solid {{surface.alt}}; }
-- QDialog#DcReturnPickDialog QPushButton#btnBack { padding: 6px 14px; border: 1px solid {{border}}; border-radius: 6px; background: {{surface}}; color: {{text}}; }
--
-- /* ═══ Company (menu 56) + Branch (menu 191) rework: C4 check box focus + B4 selected tab bar at the BOTTOM ═══
--    v67 (2026-11-24): was the draft (qt-screen 2026-11-19), appended at the END of v67 (Part 2); PART 1 was applied in place
--    (v67 lines 48-62, the two global QTabBar rules). Plan:
--    admin/plan-company-branch-master-2026-11-18.md §1 C4, B4 (user 18/11: "2 bottom").
--
--    TOKENS ONLY. The one url() is the check-mark icon v66 already uses (SaleOrderDesk: check_white.svg); this uses
--    its black twin, which is in the same resource file (src/icons.qrc: resources/assets/icons/check_black.svg).
--
--    Two parts:
--
--    PART 1 — B4, EDIT IN PLACE, NOT ADD: v66 lines 48–61, the two global rules at the top of the template
--    (after `QTabWidget::pane { … }`). The bar moves from the top to the bottom and the selected tab draws it:
--
--      v66 (before):                                  v67 (after):
--        QTabBar::tab {                                 QTabBar::tab {
--          background: {{surface.alt}};                   background: {{surface.alt}};
--          color: {{text.muted}};                         color: {{text.muted}};
--          border: none;                                  border: none;
--          border-top: 3px solid transparent;             border-bottom: 3px solid transparent;
--          padding: 6px 16px;                             padding: 6px 16px;
--          margin-right: 2px;                             margin-right: 2px;
--        }                                              }
--
--        QTabBar::tab:selected {                        QTabBar::tab:selected {
--          background: {{surface}};                       background: {{surface}};
--          color: {{text}};                               color: {{text}};
--          font-weight: 700;                              font-weight: 700;
--        }                                                border-bottom: 3px solid {{primary}};
--                                                       }
--
--    (`border-bottom: … transparent` on every tab keeps the tabs the same height whether selected or not; the
--    `QTabWidget::pane { border-top: 1px solid {{border}}; top: -1px; }` line runs under the tabs and the selected
--    tab's bar sits on it.)
--
--    Who changes: every QTabWidget / QTabBar with no rule of its own — every NexCrudForm with tabs (Company,
--    Branch, Customer, Supplier, Item, Ledger, Employee …) and the .ui screens with plain tabs.
--    Who does NOT change (checked, v66): the screens with their own tab rules all carry #ids in their selectors, so
--    they outrank the global `QTabBar::tab:selected` (0 ids) property by property, and their `::tab` rule's
--    `border-bottom: none` (App Themes, Till Masters, Till Approval Setup, Settlement Reconciliation) or
--    `border: none` (Till Cockpit, Till Business Day, Till Safe Office, Txn History) wins over the new bottom bar:
--      QDialog#AppThemeEntry QTabWidget#tabs QTabBar::tab(:selected)                — keeps its 3px TOP bar
--      QDialog#TillMastersEntry QTabWidget#tabs QTabBar::tab(:selected)             — keeps its 3px TOP bar
--      QDialog#TillApprovalSetupEntry QTabWidget#tabs QTabBar::tab(:selected)       — keeps its 3px TOP bar
--      QDialog#SettlementReconciliationEntry QTabWidget#tabs QTabBar::tab(:selected) — keeps its 3px TOP bar
--      QDialog#TillSessionCockpit #tabsDocs, #TillBusinessDayEntry #tabsMain, #TillSafeOffice #tabsLeft/#tabsRight,
--      #TxnHistoryDialog #tabsHistory, PartyOutstanding #poTabs, ItemLedger #ilTabs, StockSummary #ssTabs
--                                                                                   — keep their own 2px underline
--      QDialog#canvasWindow QTabBar::tab (Print Designer)                           — `border-bottom:0` keeps it bare
--    So no override is needed. Checked offscreen (qt-screen 2026-11-19, the v66 text with this edit, Fusion): a
--    plain QTabWidget's selected tab has the {{primary}} bar in its bottom 3 rows and none at the top; QDialog
--    #AppThemeEntry / #TillMastersEntry QTabWidget#tabs have it at the top and not at the bottom.
--
--    PART 2 — C4, APPEND at the END of the template (after block-dc-1116):
--    a focused check box was invisible (v66 has no QCheckBox focus rule). The focused box's border turns
--    {{primary}}.
--    !! Qt trap (measured offscreen): a rule that gives `QCheckBox::indicator` a border switches the indicator to
--    the style sheet's own drawing, which has NO check mark — `QCheckBox::indicator:focus { border: … }` alone
--    draws a TICKED box empty while it has focus. So the focused indicator is drawn in full here (size, border,
--    background, and the tick as an image); a box without focus keeps the platform's own look. 11px + 2 × 2px
--    border = 15px, about the native size, so the caption does not jump when focus arrives.
--    `:indeterminate` (a tristate box: the Print Designer's canvas properties) gets a soft fill instead of a tick.
-- */
--
-- /* ── C4: the focused check box ── */
-- QCheckBox::indicator:focus {
--     width: 11px;
--     height: 11px;
--     border: 2px solid {{primary}};
--     border-radius: 2px;
--     background: {{surface}};
-- }
-- QCheckBox::indicator:checked:focus { image: url(:/resources/assets/icons/check_black.svg); }
-- QCheckBox::indicator:indeterminate:focus { background: {{primary.soft}}; }
--
-- /* ═══ Review list 11-19, build step 2: the quick Qt / theme batch ═══
--    v67 (2026-11-24): was the draft (qt-screen 2026-11-19). Parts 1, 2 and 3 were applied IN PLACE in v67 (the spin box
--    rule, the 15 PrintDesigner lines deleted, Voucher Types sections 1-6 + lblDeliveryHint replaced: their text is in the
--    template body, not repeated here); only PART 4 is appended, below. Built together with block-company-branch-1118.qss. Source: admin/review-answers-needed-2026-11-19.md (user 19/11: "all recommended"),
--    points 58.11 (Copy button), 62.1 / 62.3 / 62.5 / 62.7 (Print Templates), 303 V1 / V2 / V5 (Voucher Types).
--    Code: NexERP main, uncommitted (qt-screen 2026-11-19).
--
--    TOKENS ONLY: every colour below is a placeholder token. The one font family is the mono that v66 already uses, kept only on
--    the Voucher Types number preview (V2). No url().
--
--    Four parts. Parts 1–3 EDIT v66 IN PLACE (they replace or delete v66 lines, by number, in seed-template-v66.qss,
--    md5 ffdcfa68c6980103765c09addc66d6de); part 4 is APPENDED at the END of the template.
--
--    ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
--    PART 1 — 62.7 spin box padding. REPLACES v66 lines 134–136, the global rule after the "Spin, date, time and
--    date-time fields (v19)" comment:
--
--      v66 (before):                              v67 (after):
--        QAbstractSpinBox {                         QAbstractSpinBox {
--            padding-right: 26px;                       padding: 4px 26px 3px 7px;
--        }                                          }
--
--    Why: v66 :97–111 gives QLineEdit / QSpinBox / QDoubleSpinBox / QDateEdit … `padding: 5px 7px`, and :134 then adds
--    26px on the right for the up / down buttons. A spin box came out 3 px TALLER than a line edit or a combo (34 against
--    31) because its inner editor adds its own frame. 4 / 3 top / bottom bring it to the same height; 7 on the left is the
--    line edit's. Who changes: every QSpinBox / QDoubleSpinBox / QDateEdit / QTimeEdit / QDateTimeEdit with no rule of its
--    own. NOT changed: the in-grid editors (`QTableWidget QSpinBox`, v66 :80–93, two type selectors, padding 0) and
--    `QDateTimeEdit[calendarPopup="true"] { padding-right: 30px; }` (v66 :187, attribute selector: its right padding still
--    wins; top / bottom / left come from here). Measured offscreen (qt-screen 2026-11-19, Fusion, Inter 10 pt, the MAROON
--    tokens): v66 = line edit 31, combo 31, spin / double spin / date 34 px; with this rule all 31. The LEFT text indent is
--    NOT reachable from the template: Qt's style sheet never applies a spin box's left padding to its inner editor (text
--    at x 4 against a line edit's 12, before and after this rule). So the code adds it: NexStyle::alignSpinText(root)
--    (src/shared/ui/nex_style.h) gives the inner editors an 8 px left text margin -> text at 12, like the line edit.
--    Called today by the Print Designer only (62.7's screen); other screens keep the 4 px indent until they call it.
--
--    ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
--    PART 2 — 62.1 / 62.3 Print Templates (menu 62): the developer wording is gone from print_designer.ui, so these
--    v66 rules match nothing any more. DELETE v66 lines (each a one-line rule, in the "PrintDesigner: per-widget" block):
--      1937  QDialog#PrintDesigner QLabel#chipPayload { … }      (the "POST /print-templates/create" chip in the head row)
--      1939  QDialog#PrintDesigner QLabel#keyIdentity { … }
--      1943  QDialog#PrintDesigner QLabel#keyPage { … }
--      1945  QDialog#PrintDesigner QLabel#keyRail { … }
--      1946  QDialog#PrintDesigner QLabel#lblRailNote { … }
--      1947  QDialog#PrintDesigner QLabel#lblBody { … }          (its caption row hdrBody is gone: the tab is "Layout")
--      1948  QDialog#PrintDesigner QLabel#keyBody { … }
--      1949  QDialog#PrintDesigner QLabel#lblBodyNote { … }
--      1953  QDialog#PrintDesigner QLabel#lblDatasets { … }      (its caption row hdrDatasets is gone: the tab is "Data")
--      1954  QDialog#PrintDesigner QLabel#keyDatasets { … }
--      1955  QDialog#PrintDesigner QLabel#lblDatasetHint { … }
--      1956  QDialog#PrintDesigner QLabel#lblOrderNote { … }
--      1959  QDialog#PrintDesigner QLabel#lblNestNote { … }
--      1961  QDialog#PrintDesigner QLabel#keyPrompts { … }
--      1965  QDialog#PrintDesigner QLabel#lblFootHint { … }
--    KEPT (the widgets stay, with plain captions): lblIdentity "Identity", lblPage "Page", lblRail "Revisions",
--    lblPrompts "Prompts", lblContext (now one plain line: "A query can always use these names, with no prompt: …").
--
--    Checked 2026-11-19: build-v66/check_qss.py v66 -> (v66 + this block applied): validateTemplate OK (size, tokens,
--    braces, comments, url()). Its line-diff sections are v66's: they read the changed lines out of context and so list
--    every in-place replacement, the PrintDesigner deletions ("no known scope") and the copy / clone / #PrintDesigner
--    rules as faults or unknowns. The v67 build needs a v67 edition of the checker (scopes for PrintDesigner and the
--    master-list buttons, and these replaced sections declared as replaced).
--
--    ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
--    PART 3 — 303 V2 / V5 / V1 Voucher Types (menu 303): the app font everywhere, mono only on the number preview.
--    REPLACES v66 lines 4953–5081: sections 1–6 of the Voucher Types block (from "1. the screen" down to the
--    `QPushButton#btnSave:disabled` rule). Section 7 (v66 5083–5089, the SALE BILL's Voucher Type pick, a sales screen)
--    stays as it is. The block's header comment (v66 4924–4951) stays; its "6. the footer: hint, …" line now reads
--    "6. the footer: Cancel · Esc, Save · Ctrl+S".
--    ALSO REPLACES v66 line 5425 (inset C, the Delivery hint):
--      v66:  QDialog#VoucherTypeMaster QLabel#lblDeliveryHint { color: {{text.muted}}; font-size: 11px; }
--      v67:  QDialog#VoucherTypeMaster QLabel#lblDeliveryHint { color: {{text.muted}}; }
--
--    What changes against v66 (every other declaration is v66's, unchanged):
--      - every font-size and font-family is removed, so the screen takes the app font (QDialog: Inter, 13 px) like the
--        other masters. Exceptions: the two titles (vtTitle, lblTypeName) take the masters' title size, the template's
--        QLabel[class="lblTitle"] (20 px, 700); lblPrevSample and lblPrintedAs (the number preview: NEXT NUMBER, and
--        PRINTED AS on a row its own screen numbers) keep the mono family, at the app size;
--      - VoucherTypeTree loses qproperty-groupFontPx / chipFontPx (the delegate then paints in the tree's font); the
--        legend's D / V / N chips grow from 14 to 18 px, the tree's chip size at the app font (font height + 2);
--      - the pills lose max-height: 16px (the app font is 16 px high; they size to their text);
--      - VoucherTypeTree qproperty-rowHeight 22 -> 24 (the 18 px chips need room at the app font);
--      - lblFootHint's rule goes (V5: the label is gone from the .ui); lblTreeCount keeps its rule (the line now shows
--        the count only, "N types · M children");
--      - NEW: QLabel#vtCompany (V1, under the subtitle: "Company: <name> — its own child types are listed here; base
--        types are for all companies").
--
--    ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
--    PART 4 — APPEND at the END of the template (after block-dc-1116 / block-company-branch-1118):
--      4a  58.11: Copy / Clone list buttons (nexAction="copy" — Users, Till Approval Authority; "clone" — Print
--          Templates) had no colour rule and showed as a plain white pill. AMBER, from the warning tokens: tokens only,
--          and the only token family no other button on these lists wears (Add = green = success, Edit = blue = info,
--          Delete = red, Refresh = slate, History = teal). The brand tint ({{primary.soft}} / {{primary}}) was tried
--          first and rejected: in the default MAROON theme it made Copy a second red pill beside Delete (offscreen,
--          qt-screen 2026-11-19). Their greyed state is v66's: `[nexKeyHint="on" | "none"]:disabled` (3 selectors)
--          outranks these (2), so a Copy with no row selected greys like the others.
--      4b  62.5: the Print Designer's revision rail paints a draft row and the published row in two soft tints. The code
--          held #FEF6E7 / #EAF3EC; it now reads them from these two Q_PROPERTYs of PrintDesigner (unset = plain rows).
--          NOTE: those tints never showed in v66 (the old hex included): `QTableView::item { border: none }` (v66 :460)
--          makes the style draw the ::item rule instead of an item's own background. The rail now has a small delegate
--          (print_designer.cpp RailRowDelegate) that paints the item's background under the cell, so the tints appear.
--    ═══ */
--
-- /* ══════════════ PART 4 (append at the end) ══════════════ */
--
-- /* 4a. 58.11 — Copy / Clone on the master lists: amber (the warning tokens) */
-- QToolButton[nexRole="masterActionButton"][nexAction="copy"],
-- QToolButton[nexRole="masterActionButton"][nexAction="clone"] {
--     background-color: {{warning.bg}};
--     color: {{warning}};
--     border: 1px solid {{warning.bg}};
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="copy"]:hover,
-- QToolButton[nexRole="masterActionButton"][nexAction="clone"]:hover {
--     background-color: {{warning.bg}};
--     border: 1px solid {{warning}};
--     color: {{warning}};
-- }
--
-- QToolButton[nexRole="masterActionButton"][nexAction="copy"]:pressed,
-- QToolButton[nexRole="masterActionButton"][nexAction="clone"]:pressed {
--     background-color: {{surface}};
--     border: 1px solid {{warning}};
--     color: {{warning}};
-- }
--
-- /* 4b. 62.5 — Print Designer: the revision rail's row tints (Q_PROPERTYs of PrintDesigner; the code holds no colour) */
-- QDialog#PrintDesigner {
--     qproperty-railDraftBg: {{warning.bg}};
--     qproperty-railPublishedBg: {{success.bg}};
-- }
--
-- /* ═══ Review list 11-19, build step 3: the AUDIT batch (History buttons) ═══
--    v67 (2026-11-24): was the draft (qt-screen 2026-11-19), appended at the END of v67, after step 2's part 4. Source: admin/review-config-screens-2026-11-19.md
--    246.2 (App Settings History), keys file admin/step3-audit-keys-2026-11-19.md.
--    Code: NexERP main, uncommitted (qt-screen 2026-11-19).
--
--    TOKENS ONLY: the one colour is {{primary}}. No font family, no url().
--
--    ONE part, APPENDED at the END of the template (after step 2's part 4). It edits nothing in v66.
--
--    What it styles:
--      App Settings (menu 246) — every setting row now ends in a small "history" link (QPushButton#settingHistory, flat,
--      not a Tab stop) that opens that setting's change history. It is the same kind of link as the row's "reset"
--      (v66 2181–2182, QPushButton#settingReset), so it takes the same look, with 10 px of room on its left so that
--      "reset  history" do not run together on a row that has both.
--      Without this rule (v66 as it is) the link draws as an ordinary push button on every row: it works, it just
--      looks heavier than "reset" beside it.
--
--    NOT styled here, on purpose:
--      - the Change History dialog's new note line (QLabel#lblAuditNote, the change's own sentence, word-wrapped) and
--        its caption (QLabel#lblAuditDetail, "What changed" / "Created with") take the template's plain QLabel look;
--      - the four new History buttons (Ledger Mapping QPushButton#btnHistory in QDialog#LedgerMapEntry, Print Templates
--        QDialog#PrintDesigner QPushButton#btnHistory + the list's toolbar History, Print Assignments
--        QDialog#PrintAssignments QPushButton#btnHistory) are plain push buttons: v66 has no per-button rule on those
--        screens, so they look like the buttons beside them already.
-- */
--
-- /* ══════════════ PART 1 — append at the end of the template ══════════════ */
-- /* App Settings (menu 246): the row's "history" link, as its "reset" link */
-- QPushButton#settingHistory,
-- QPushButton#settingHistory * { border:none; background:transparent; padding:0px 0px 0px 10px; color:{{primary}}; font-size:11px; }
--
-- /* ═══ DRAFT block (qt-screen, 2026-11-20): Item master (menu 29) batch 1 — v67 (2026-11-24): appended at the END of
--        v67 (later rules win).
--        Review: inventory/review-item-master-2026-11-20.md (Q1 part units, Q10 profit line), answered "all recommended".
--        Code: NexERP main src/modules/inventory/master/items/ (item_entry.ui / .cpp, item_price_grid_controller.cpp).
--
--    What the code does (no colours or fonts in code or .ui):
--    - QLabel#lblUnitChain (item_entry.ui, under the Unit Conversion grid, word-wrapped, plain text): a live sentence
--        "Stock is counted in Bag · 1 BOX = 10 Bag · 1 PCS = 0.1 Bag".
--      It carries nexTone="warn" (NexStyle::set) while a PART unit's 1 ÷ factor is not exact at 6 decimals; a second line
--      then says "12 PCS = 0.999996 Bag; selling a whole Bag after receiving 12 PCS can go a little negative."
--      Without this block the line shows as plain label text (readable, just not muted / not amber).
--    - QLabel#lblProfitSummary (under the Pricing grid, class="fieldLabel", rich text, word-wrapped, two lines kept):
--      the user asked for it BOLD (Q10). Its profit figures keep their green / red from the theme's rate colours.
--    - The Unit Conversion grid's cells whose unit is in use paint with the palette's PlaceholderText (muted), as the
--      price grid's locked cells already do — no rule needed. ═══ */
--
-- QDialog#ItemEntry QLabel#lblUnitChain {
--     color: {{text.muted}};
--     padding: 2px 4px;
-- }
-- QDialog#ItemEntry QLabel#lblUnitChain[nexTone="warn"] {
--     color: {{warning}};
--     background: {{warning.bg}};
--     border-radius: 4px;
--     padding: 4px 8px;
-- }
--
-- /* v78 (B1): folded into its role (roles-kit/build_batch.py): QDialog#ItemEntry QLabel#lblProfitSummary */
--
-- /* ═══ DRAFT block (main session, 2026-11-24): Change Selling Price (menu 30) rework P1 + the Ctrl+R popup —
--        v67 (2026-11-24): appended at the END of v67 (later rules win);
--        the DROP list below was applied in v67 (36 v66 lines, see pending-v67.md).
--        Plan: inventory/plan-change-selling-price-rework-p1-2026-11-23.md; mockup v2 change_selling_price_rework_mockup*.png.
--        Code: NexERP main src/modules/inventory/stock/sellingprice/ (change_selling_price_entry.ui, change_cost_dialog.ui,
--        new_price_line_dialog.ui, selling_price_filter_dialog.ui, quick_rate_dialog.cpp, change_selling_price_dialogs.cpp).
--
--    What needs no rule here:
--    - The grid's pills (All branches / a store's own / No price yet), the ↑ marks, the red / amber cells and the level bands
--      (NexHeaderBands cspLevelBands, qrLevelBands) are PAINTED from theme tokens (text, surface.alt, info, info.bg,
--      warning, warning.bg, success, danger, danger.bg) — a token change re-colours them.
--    - nexRole dlgTitle / dlgMuted / primary on the new dialogs use the global rules already in the template.
--
--    DROP when merging (menu 30's old screen; these widgets are gone since P1, NexERP 226f648):
--      QDialog#ChangeSellingPriceEntry … #lblScopeNote, #lblRowsHint, #lblValidation (+ [nexTone="amber"|"red"]),
--        #lblFourTitle, #lblFourWhich, #capMarkup, #capWot, #capPrice, #capMargin, #arr1, #arr2, #arr3, #lblFourNote,
--        #lblCess, #lblRowNote (+ [nexTone="new"|"plain"]), #lblRowTitle[nexTone="new"|"plain"], #chipBucketBr,
--        #chipBucketCh, #chipMaster, Line#lineTitle (+ " *"), QFrame[card="new"], QFrame[card="violet"],
--        QLabel[cardTitle="true"] colour #7B1113 (replaced below);
--      QDialog#QuickRateDialog QPushButton#qrScope (+ :checked, :disabled), QLabel#qrRights (+ [nexTone="ok"|"warn"]).
--    KEEP: the rest of the ChangeSellingPriceEntry and QuickRateDialog rules (lblFormTitle, lblSubtitle, lblChangedChip,
--      lblHint, frameButtons, chipNew is RE-STATED below with tokens, qrTitle, qrSub, qrSide, qrLive, qrSection, qrNote …).
--    ALSO DROP (11-24, the user removed the Stock Count grid key hint that pushed the screen off the window):
--      QDialog#PhysicalStockEntry QLabel#lblGridHint — the widget is gone.
--    The old ChangeSellingPriceEntry rules use hex colours; the ones below use tokens only. ═══ */
--
-- /* ── menu 30: the strip under the title ──────────────────────────────────── */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#ChangeSellingPriceEntry QFrame#frameLoaded */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#ChangeSellingPriceEntry QLabel#lblLoadedChange | QDialog#ChangeSellingPriceEntry QLabel#lblPriceFromNote | QDialog#ChangeSellingPriceEntry QLabel#lblLegend */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#ChangeSellingPriceEntry QLabel#lblFilterSummary */
-- /* "You: HEAD OFFICE user (Acme Foods). A change on an All branches line …" */
-- /* v77 (TR-03): cut, no widget has these names at NexERP 1a9fe64: QDialog#ChangeSellingPriceEntry QLabel#lblWho */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#ChangeSellingPriceEntry QLabel#lblLinesCaption */
-- /* "From purchase PI… · date · supplier" (P2 opens menu 30 from a bill; hidden otherwise) */
-- QDialog#ChangeSellingPriceEntry QLabel#lblOriginBanner {
--     color: {{info}};
--     background: {{info.bg}};
--     border-radius: 4px;
--     padding: 4px 10px;
--     font-weight: 600;
-- }
--
-- /* ── menu 30: the live line under the grid ───────────────────────────────── */
-- QDialog#ChangeSellingPriceEntry QFrame#frameProfit {
--     background: transparent;
--     border-top: 1px solid {{border}};
-- }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#ChangeSellingPriceEntry QLabel#lblProfitLine */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#ChangeSellingPriceEntry QLabel#lblSaveLine */
--
-- /* ── Row details · F6 (cspDetailsPopup: frameRow + frameSrc moved into it) ── */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#cspDetailsPopup */
-- QDialog#ChangeSellingPriceEntry QFrame[card="true"],
-- QDialog#cspDetailsPopup QFrame[card="true"] {
--     background: {{surface.alt}};
--     border: 1px solid {{border}};
--     border-radius: 6px;
-- }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#ChangeSellingPriceEntry QLabel[cardTitle="true"] | QDialog#cspDetailsPopup QLabel[cardTitle="true"] */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#cspDetailsPopup QLabel[cap="true"] */
-- /* The legend chips — the same colours the grid's Branch pills are painted with. */
-- QDialog#ChangeSellingPriceEntry QLabel#chipAll,
-- QDialog#ChangeSellingPriceEntry QLabel#chipOwn,
-- QDialog#ChangeSellingPriceEntry QLabel#chipNoPrice,
-- QDialog#ChangeSellingPriceEntry QLabel#chipNew {
--     font-weight: bold;
--     font-size: 11px;
--     padding: 2px 10px;
--     border-radius: 9px;
-- }
-- QDialog#ChangeSellingPriceEntry QLabel#chipAll     { color: {{text}};    background: {{border}}; }
-- QDialog#ChangeSellingPriceEntry QLabel#chipOwn     { color: {{info}};    background: {{info.bg}}; }
-- QDialog#ChangeSellingPriceEntry QLabel#chipNoPrice { color: {{warning}}; background: {{warning.bg}}; }
-- QDialog#ChangeSellingPriceEntry QLabel#chipNew     { color: {{success}}; background: {{success.bg}}; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#ChangeSellingPriceEntry QLabel#lblSrcAll | QDialog#ChangeSellingPriceEntry QLabel#lblSrcOwn | QDialog#ChangeSellingPriceEntry QLabel#lblSrcNoPrice | QDialog#ChangeSellingPriceEntry QLabel#lblSrcNew */
--
-- /* ── Filter · F3 (selling_price_filter_dialog.ui) ────────────────────────── */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#SellingPriceFilterDialog */
-- QDialog#SellingPriceFilterDialog QLabel[nexRole="sectionCap"] {
--     color: {{primary}};
--     font-weight: bold;
--     font-size: 12px;
--     padding-top: 6px;
-- }
-- QDialog#SellingPriceFilterDialog QLabel#lblBranchNote {
--     color: {{text.muted}};
--     font-size: 11px;
-- }
--
-- /* ── + Line · Ctrl+D (new_price_line_dialog.ui) ──────────────────────────── */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#NewPriceLineDialog */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#NewPriceLineDialog QFrame#framePreview */
-- QDialog#NewPriceLineDialog QLabel#lblPreview {
--     color: {{text}};
--     padding: 6px 10px;
-- }
--
-- /* ── Change cost · Ctrl+Shift+R (change_cost_dialog.ui): % / ₹ toggles, as 298's ── */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#ChangeCostDialog */
-- QDialog#ChangeCostDialog QPushButton#btnPercent,
-- QDialog#ChangeCostDialog QPushButton#btnRupees {
--     min-width: 34px;
--     padding: 3px 10px;
--     border: 1px solid {{border}};
--     border-radius: 4px;
--     background: {{surface}};
--     color: {{text}};
-- }
-- QDialog#ChangeCostDialog QPushButton#btnPercent:checked,
-- QDialog#ChangeCostDialog QPushButton#btnRupees:checked {
--     background: {{primary}};
--     color: {{on.primary}};
--     border-color: {{primary}};
-- }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#ChangeCostDialog QLabel#lblCostSummary */
-- QDialog#ChangeCostDialog QLabel#lblChangeNote,
-- QDialog#ChangeCostDialog QLabel#lblCostFoot {
--     color: {{text.muted}};
--     font-size: 11px;
-- }
--
-- /* ── Price below cost (BelowCostDialog, shared with menu 244) ────────────── */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#belowCostDialog */
-- QDialog#belowCostDialog QLabel#lblBelowCostTitle {
--     color: {{danger}};
--     font-size: 16px;
--     font-weight: bold;
-- }
--
-- /* ── Ctrl+R popup: the menu 30 grid for one item ─────────────────────────── */
-- QDialog#QuickRateDialog NexTable#qrGrid {
--     border: 1px solid {{border}};
-- }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#QuickRateDialog QLabel#qrCaption */
--
-- /* ═══ DRAFT block (qt-screen, 2026-11-25): Sticker printing S-P1 — Sticker Printing (menu 32), the Print Designer's
--        Label sheet, Print Assignments' Test print, the item card's Sticker design, App Settings' cost code letters.
--        v68 (2026-11-26): was the draft (qt-screen 2026-11-25), appended at the END of v68 (later rules win);
--        checked against NexERP main 77c66ca, after the two review fix batches (build-v68/check_v68.txt).
--        Plan: printing/sticker-printing/plan-sticker-printing-sp1-2026-11-25.md §8; pictures sticker_sp1_mockup_1 / 2 / 4 (v6) / 5.
--        Code: NexERP main src/modules/inventory/stickers/ (sticker_printing_entry.ui, sticker_add_items_dialog.ui,
--        sticker_reprint_dialog.ui, sticker_print_dialog.cpp, sticker_design_picker.cpp, sticker_lot_popup.cpp,
--        sticker_lines_delegate.cpp), admin/printing (print_designer.ui, print_assignment_editor.cpp,
--        canvas/canvas_window.cpp), items/item_entry.ui, admin/settings/app_settings_entry.cpp.
--
--    What needs no rule here:
--    - The Print list's painted parts (group header band, "other size" / "no barcode" / "pick batch" pills, the design
--      colours, a refused line) fall back to the theme tokens when the qproperties below are unset (surface.alt, warning,
--      warning.bg, danger, danger.bg, info, text.muted) — the qproperties only fine-tune them.
--    - nexRole dlgTitle / dlgMuted / primary on the popups use the global rules already in the template.
--    - The jobs list's Status badge (Printed / Failed / Sent) comes from TxnBadgePalette. ═══ */
--
-- /* ── menu 32: the screen ──────────────────────────────────────────────────── */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StickerPrintingEntry */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StickerPrintingEntry QLabel#lblFormTitle */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StickerPrintingEntry QLabel#lblSubtitle | QDialog#StickerPrintingEntry QLabel#lblRights */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StickerPrintingEntry QLabel#lblDesignKey */
--
-- /* The printer chip: the assigned name (blue), changed for this job (amber), none set (red). */
-- QDialog#StickerPrintingEntry QLabel#chipPrinter {
--     background: {{info.bg}};
--     color: {{info}};
--     font-weight: 600;
--     padding: 3px 12px;
--     border-radius: 10px;
-- }
-- QDialog#StickerPrintingEntry QLabel#chipPrinter[nexTone="changed"] { background: {{warning.bg}}; color: {{warning}}; }
-- QDialog#StickerPrintingEntry QLabel#chipPrinter[nexTone="none"] { background: {{danger.bg}}; color: {{danger}}; }
-- /* "Change printer…" and the Reprint dialog's "Change…": links, not buttons. */
-- QDialog#StickerPrintingEntry QPushButton#btnChangePrinter,
-- QDialog#StickerReprintDialog QPushButton#btnChangePrinter {
--     border: none;
--     background: transparent;
--     color: {{focus}};
--     font-weight: 600;
--     padding: 2px 4px;
-- }
-- QDialog#StickerPrintingEntry QPushButton#btnChangePrinter:hover,
-- QDialog#StickerReprintDialog QPushButton#btnChangePrinter:hover { text-decoration: underline; }
--
-- /* The grid: rows as menu 30 / 298; its painted colours. */
-- QDialog#StickerPrintingEntry StickerLinesGrid#tblPrintList {
--     qproperty-rowHeight: 26;
--     qproperty-groupBg: {{table.header.bg}};
--     qproperty-groupFg: {{text}};
--     qproperty-otherSizeFg: {{warning}};
--     qproperty-otherSizeBg: {{warning.bg}};
--     qproperty-noBarcodeFg: {{danger}};
--     qproperty-noBarcodeBg: {{danger.bg}};
--     qproperty-designItemFg: #6D28D9;          /* the item's own design: violet, picture 4 (9) */
--     qproperty-designOtherFg: {{text.muted}};  /* the purpose's design: grey */
--     qproperty-problemFg: {{danger}};
--     qproperty-readOnlyFg: {{text.muted}};
--     qproperty-strongWeight: 600;
-- }
--
-- /* "80 labels to print · SAMPLE item 50 × 25: 50 (25 rows) · …" — the counts strip (picture 4). */
-- QDialog#StickerPrintingEntry QLabel#lblSummaryStrip {
--     background: {{warning.bg}};
--     color: {{text}};
--     border: 1px solid {{warning}};
--     border-radius: 4px;
--     padding: 6px 12px;
--     font-weight: 600;
-- }
--
-- /* The side pane: the selected line's label and "This design: n rows". */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StickerPrintingEntry QFrame#frameSide */
-- QDialog#StickerPrintingEntry QLabel#lblPreviewTitle {
--     background: {{table.header.bg}};
--     color: {{primary}};
--     font-weight: 600;
--     padding: 4px 8px;
-- }
-- QDialog#StickerPrintingEntry QPdfView#pdfPreview { background: {{surface.alt}}; border: none; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StickerPrintingEntry QLabel#lblDesignRowsTitle */
-- QDialog#StickerPrintingEntry QTableWidget#tblDesignRows { border: none; background: {{surface}}; }
-- QDialog#StickerPrintingEntry QTableWidget#tblDesignRows::item {
--     background: {{surface.alt}};
--     border: 1px solid {{border}};
--     border-radius: 3px;
--     margin: 2px;
-- }
--
-- /* Printed jobs: the note under the list and the lines' heading. */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StickerPrintingEntry QLabel#lblJobNote */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StickerPrintingEntry QLabel#lblJobLinesTitle */
--
-- /* ── The popups ───────────────────────────────────────────────────────────── */
-- QDialog#StickerPrintDialog QLabel#lblPrintIcon {
--     background: {{info.bg}};
--     color: {{info}};
--     font-weight: bold;
--     font-size: 16px;
--     min-width: 32px; max-width: 32px; min-height: 32px; max-height: 32px;
--     border-radius: 16px;
-- }
-- QDialog#StickerPrintDialog QLabel#lblPrintText { color: {{text}}; font-size: 13px; }
-- QDialog#StickerLotPopup QLabel#lblLotTitle { color: {{text.muted}}; font-size: 12px; font-weight: 600; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StickerAddItemsDialog QLabel#lblAddTitle */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StickerReprintDialog QLabel#lblReprintNote */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StickerReprintDialog QLabel#lblSheetsOnly */
--
-- /* ── Print Designer (menu 62): the Label sheet group ──────────────────────── */
-- QDialog#PrintDesigner QLabel#lblLabelSheet { color: {{focus}}; font-weight: 600; }
-- QDialog#PrintDesigner QLabel#lblLabelSheetNote { color: {{text.muted}}; }
-- QDialog#PrintDesigner QLineEdit#edPageWorkedOut { background: {{surface.alt}}; color: {{text}}; }
-- /* The canvas: the red bar above a SAMPLE design (never printed). */
-- QLabel#canvasSampleBar {
--     background: {{danger}};
--     color: {{on.primary}};
--     font-weight: bold;
--     padding: 4px 8px;
-- }
--
-- /* ── Print Assignments (menu 248): Test print · Ctrl+T ────────────────────── */
-- QPushButton#btnAssignTestPrint { font-weight: 600; }
--
-- /* ── App Settings (menu 246): cost code letters ───────────────────────────── */
-- QWidget#costCodeEditor QLabel#costCodeDigit { color: {{text.muted}}; font-size: 11px; }
-- QWidget#costCodeEditor QLineEdit { font-weight: bold; font-size: 14px; padding: 2px 0; }
--
-- /* ═══ DRAFT block (qt-screen, 2026-11-26): Sticker printing S-P2 — stickers from a posted Purchase Entry / Shortage
--        Receipt. v69 (2026-11-26): was the draft (qt-screen 2026-11-26), appended at the END of v69, after the S-P1 block
--        (v68; later rules win). Tokens only. Checked against the NexERP main working tree with the S-P2 review fixes
--        (build-v69/check_v69.txt).
--        Plan: printing/sticker-printing/plan-sticker-printing-sp2-2026-11-26.md §8.9; pictures sticker_sp2_mockup_1..4 (v2).
--        Code: NexERP main src/modules/inventory/stickers/ (sticker_doc_picker.ui, sticker_after_post.cpp,
--        sticker_lines_delegate.h, sticker_printing_entry.ui), purchase/invoice/purchase_invoice_entry.ui,
--        purchase/shortage/shortage_receipt_entry.ui.
--
--    What needs no rule here:
--    - The picker's State badge (Not printed / Part · 60 of 96 = amber, Printed = green) and Printed jobs' Status come from
--      TxnBadgePalette (the grids' badge delegate).
--    - The question after Post, "Nothing left to print", "Already in the list": AppMessage (the global rules).
--    - nexRole dlgTitle / dlgMuted / primary on the picker use the global rules already in the template.
--    - btnQuickStickers takes the quick bar's own QToolButton rules (frameQuick) of each screen; its glyph is
--      resources/assets/icons/quick/price_check.svg (the GRN's old Print labels glyph). ═══ */
--
-- /* ── The sticker state pill beside the status (SM2-2, picture 1 (1)) ───────── */
-- QDialog#PurchaseInvoiceEntry QLabel#lblStickerState,
-- QDialog#ShortageReceiptEntry QLabel#lblStickerState {
--     font-size: 11px;
--     font-weight: bold;
--     padding: 3px 12px;
--     border-radius: 10px;
--     color: {{warning}};
--     background: {{warning.bg}};
-- }
-- /* "Stickers · not printed" — amber, as the picture */
-- QDialog#PurchaseInvoiceEntry QLabel#lblStickerState[nexTone="notprinted"],
-- QDialog#ShortageReceiptEntry QLabel#lblStickerState[nexTone="notprinted"] { color: {{warning}}; background: {{warning.bg}}; }
-- /* "Stickers · part 120 of 210" — amber */
-- QDialog#PurchaseInvoiceEntry QLabel#lblStickerState[nexTone="part"],
-- QDialog#ShortageReceiptEntry QLabel#lblStickerState[nexTone="part"] { color: {{warning}}; background: {{warning.bg}}; }
-- /* "Stickers · printed" — green */
-- QDialog#PurchaseInvoiceEntry QLabel#lblStickerState[nexTone="printed"],
-- QDialog#ShortageReceiptEntry QLabel#lblStickerState[nexTone="printed"] { color: {{success}}; background: {{success.bg}}; }
--
-- /* ── Menu 32: the Print list's From / Printed (SM2-6, pictures 3-4) ───────── */
-- /* Printed "30 of 30" green (in full), "40 of 60" amber (part); a line printed in full greys with readOnlyFg. */
-- QDialog#StickerPrintingEntry StickerLinesGrid#tblPrintList {
--     qproperty-printedDoneFg: {{success}};
--     qproperty-printedPartFg: {{warning}};
-- }
--
-- /* ── Load from a document · Ctrl+O (picture 2) ────────────────────────────── */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StickerDocPicker */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StickerDocPicker QLabel#lblPickTitle */
-- QDialog#StickerDocPicker QLabel#lblPickSub { color: {{text.muted}}; font-size: 12px; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StickerDocPicker QLabel#lblFrom | QDialog#StickerDocPicker QLabel#lblTo | QDialog#StickerDocPicker QLabel#lblType | QDialog#StickerDocPicker QLabel#lblSupplier | QDialog#StickerDocPicker QLabel#lblDocNo | QDialog#StickerDocPicker QLabel#lblShow */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StickerDocPicker QLabel#lblCount */
--
-- /* ═══ DRAFT block (qt-screen, 2026-11-26): Change Selling Price P2 — cost after a purchase (menu 30's purchase view,
--        Purchase Entry's Selling prices button, the sticker question's pending-prices line). v70 (2026-11-27): was the
--        draft (qt-screen 2026-11-26), appended at the END of v70, after v69's rules (later rules win). Tokens only.
--        Checked against NexERP main 305a828 (build-v70/check_v70.txt).
--        Plan: inventory/plan-change-selling-price-p2-cost-after-purchase-2026-11-24.md §8 + addendum 1 (2026-11-26) §8;
--        pictures change_selling_price_p2_addendum_1_mockup.png (A, C, D), change_selling_price_p2_purchase_side_mockup.png.
--        Code: NexERP main src/modules/inventory/stock/sellingprice/ (change_selling_price_entry.ui, the delegate),
--        src/modules/purchase/invoice/purchase_invoice_entry.ui, src/modules/inventory/stickers/sticker_wording.cpp.
--
--    What needs no rule here:
--    - btnQuickSellingPrices takes Purchase Entry's quick bar rules (QFrame#frameQuick QToolButton); its glyph is
--      resources/assets/icons/quick/price_change.svg (already in icons.qrc).
--    - menu 30's purchase view reuses its own labels: lblFormTitle, lblSubtitle, lblOriginBanner (v69 :5941), the
--      QLabel[cap="true"] rule (lblCloseNote, capRowBill), the Row details card (lblValBill = a QLabel in frameRow).
--    - From the bill's pills, the "bill" chip, "was …" and "kept (By User)" are painted by the grid's delegate from the
--      theme tokens (primary / primary.soft, surface.alt / text.muted, warning / warning.bg, text.muted).
--    - The Check column's chips (COST + PRICES, COST ONLY, LATER BILL, NO PRICE YET, TO REVIEW, REVIEWED …) use the
--      existing chip tones (success / info / warning / muted) of the purchase grid.
--    - "Posted — please note" / "Cancelled — please note" are AppMessage (the global rules). ═══ */
--
-- /* ── The sticker question's pending-prices line (P2A-Q2, addendum picture C): an amber box between the question's
--       line and its to-do. QLabel#msgNote[nexTone="warning"], built by StickerWording::ask. ───────────────────────── */
-- AppMessage#appMessage QLabel#msgNote {
--     color: {{warning}};
--     background: {{warning.bg}};
--     border: 1px solid {{warning.bg}};
--     border-radius: 6px;
--     padding: 8px 10px;
-- }
-- AppMessage#appMessage QLabel#msgNote[nexTone="warning"] { color: {{warning}}; background: {{warning.bg}}; }
--
-- /* ── Menu 30's purchase view: the note beside Close · Esc ("Close keeps everything as it was; …"), small and grey ── */
-- QDialog#ChangeSellingPriceEntry QFrame#frameButtons QLabel#lblCloseNote { color: {{text.muted}}; font-size: 11px; padding-right: 6px; }
--
-- /* ═══ DRAFT block (qt-screen, 2026-11-28): kit phase 1, Phase A (masters) — the item card's Made from tab, the Scrap
--        fields, menu 30's Made from filter / Cost = recipe cost, App Settings' Bulk godown picker. v71 (2026-12-01): was the
--        draft, appended at the END of v71 after v70's rules (later rules win); checked against NexERP main 17a4e38
--        (build-v71/check_v71.txt). Dropped as dead: the selector "... > QWidget#ItemMadeFromTab" of the first rule
--        (item_entry.ui places the tab as madeFromTab, so no widget is called ItemMadeFromTab at run time). Tokens only:
--        the draft's three fixed colours became tokens in v71 (the user, 2026-12-01) - the headings' blue = info and the
--        rules' grey = border (the same values in all three themes); the amber line's border = warning, as v70's and kit
--        B1's own amber strips (no token has the draft's light amber).
--        Plan: inventory/kit-repack/plan-kit-phase-1-2026-11-27.md §7; pictures kit_repack_mockup_2 / _3 (v4) and
--        kit_phase_1_ui_mockup.png (A, B, C).
--        Code: NexERP main src/modules/inventory/master/items/item_made_from_tab.ui (QWidget#ItemMadeFromTab inside
--        QDialog#ItemEntry), item_entry.ui (chkIsScrap / txtScrapRate / ddScrapOf, tabMadeFrom / scrollMadeFrom),
--        stock/sellingprice/selling_price_filter_dialog.ui (ddFilter_madeFrom), change_cost_dialog.ui (radRecipeCost),
--        admin/settings/app_settings_entry.cpp (QWidget#bulkGodownEditor).
--
--    What needs no rule here:
--    - Hints / notes on the tab use nexRole="dlgMuted" (global rule, v70 line ~1863).
--    - The field labels carry class="fieldLabel" like the rest of the card.
--    - The in-cell dropdowns (Input item, Own bulk godown) are NexDropdownSingle editors: their QLineEdit is covered by the
--      global "QTableWidget QLineEdit" rule (no border, table.row background).
--    - The grids (tblInputs 91, tblUsedIn 92, tblBulkGodowns 93, tblFamily local) take the NexTable rules.
--    - Menu 30's new filter row and radio, App Settings' picker: the dialogs' existing rules. ═══ */
--
-- /* ── The tab sits on the card's own background; no frame of its own ───────── */
-- /* v78 (B1): folded into its role (roles-kit/build_batch.py): QDialog#ItemEntry QScrollArea#scrollMadeFrom */
--
-- /* ── Section headings inside the tab: as the card's (Primary Information …) ─ */
-- QDialog#ItemEntry QLabel#lblPackLabelHeading,
-- QDialog#ItemEntry QLabel#lblUsedInHeading,
-- QDialog#ItemEntry QLabel#lblBulkHeading { color: {{info}}; letter-spacing: 0.3px; }
-- /* v78 (B1): folded into its role (roles-kit/build_batch.py): QDialog#ItemEntry QFrame#rulePackLabel | QDialog#ItemEntry QFrame#ruleUsedIn | QDialog#ItemEntry QFrame#ruleBulk */
-- QDialog#ItemEntry QLabel#lblInputsHeading { font-weight: 600; }
--
-- /* ── Cost now: the read-only figure boxes, and "with GST 5 %: 22.05" (mockup A1, blue pill) ── */
-- QDialog#ItemEntry QLineEdit#txtCostNow,
-- QDialog#ItemEntry QLineEdit#txtNetQty { background: {{surface.alt}}; color: {{text}}; }
-- QDialog#ItemEntry QLabel#lblCostWithGst {
--     background: {{info.bg}};
--     color: {{info}};
--     font-size: 11px;
--     font-weight: bold;
--     padding: 2px 10px;
--     border-radius: 9px;
-- }
--
-- /* ── N3: "Not at the bill yet" — the amber line under Stock policy (mockup A2) ── */
-- QDialog#ItemEntry QLabel#lblNotAtBill[nexTone="warning"] {
--     background: {{warning.bg}};
--     color: {{warning}};
--     border: 1px solid {{warning}};
--     border-radius: 4px;
--     padding: 6px 12px;
-- }
--
-- /* ── The input's family box (picture 2, point 11): green-tinted, read-only ── */
-- QDialog#ItemEntry QFrame#frmFamily {
--     background: {{success.bg}};
--     border: 1px solid {{success}};
--     border-radius: 6px;
-- }
-- /* v78 (B1): folded into its role (roles-kit/build_batch.py): QDialog#ItemEntry QFrame#frmFamily QLabel#lblFamilyTitle */
--
-- /* ── Scrap fields on the Shelf life row (mockup A4): greyed until Scrap is ticked ── */
-- QDialog#ItemEntry QLabel#lblScrapRate:disabled,
-- QDialog#ItemEntry QLabel#lblScrapOf:disabled { color: {{text.muted}}; }
--
-- /* ═══ DRAFT block (qt-screen, 2026-11-30): kit phase 1, Phase B1 — Stock Conversion (menu 43), Make and Break, and
--        its "Above the allowed loss" box. v71 (2026-12-01): was the draft, appended at the END of v71
--        after block-kit-p1-a-1128.qss (later rules win); checked against NexERP main 17a4e38 (build-v71/check_v71.txt).
--        Tokens only.
--        Plan: inventory/kit-repack/plan-kit-phase-1-2026-11-27.md §12 item 6 (title chip, check chips, amber cap, cost
--        panel); pictures kit_repack_mockup_4_repack.png (v3) and kit_repack_mockup_5_make_break.png (v4).
--        Code: NexERP main src/modules/inventory/stock/conversion/stock_conversion_entry.ui (QDialog#StockConversionEntry)
--        and stock_conversion_dialogs.cpp (QDialog#StockConversionConfirmDialog).
--
--    What needs no rule here:
--    - The grids (tblMade 94, tblInputs 95, tblScrap / tblBreakScrap 96, tblBreak 97, tblBack 98, tblCost local) take the
--      NexTable rules. Their in-cell looks are painted by StockConversionDelegate from the theme tokens: muted (grey,
--      worked-out cells), warning (the expiry capped by an input lot, the capping lot, an EXPIRED lot), danger (a refused
--      cell), the Check chips "within" (success) / "above", "short n" (danger) and the EXPIRED bucket chip (warning).
--    - The in-cell editors (NexDropdownSingle, QComboBox, QLineEdit) take the global "QTableWidget QLineEdit" rules.
--    - The F1 sheet (QDialog#TxnKeysDialog), History (QDialog#TxnHistoryDialog), the list (TxnMainView) and AppMessage
--      boxes have their own rules already.
--    - The other footer buttons take the global QPushButton rules; only Save (filled) and Cancel (red outline) are set
--      here, as picture 4 draws them. ═══ */
--
-- /* ── The screen ───────────────────────────────────────────────────────────── */
-- QDialog#StockConversionEntry { background-color: {{primary.softer}}; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StockConversionEntry QLabel#lblFormTitle */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StockConversionEntry QLabel#lblSubtitle */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StockConversionEntry QLabel#lblModeHint */
--
-- /* The status chip beside the title: DRAFT amber, POSTED green, CANCELLED red (as Stock Adjustment's, in tokens). */
-- QDialog#StockConversionEntry QLabel#lblStatus {
--     font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px;
--     color: {{warning}}; background: {{warning.bg}};
-- }
-- QDialog#StockConversionEntry QLabel#lblStatus[nexTone="posted"] { color: {{success}}; background: {{success.bg}}; }
-- QDialog#StockConversionEntry QLabel#lblStatus[nexTone="cancelled"] { color: {{danger}}; background: {{danger.bg}}; }
--
-- /* The two modes (picture 4, point 1): one segmented pair, the chosen one filled. Fixed once saved = disabled. */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StockConversionEntry QFrame#frameMode */
-- QDialog#StockConversionEntry QFrame#frameMode QPushButton {
--     background: {{surface}}; color: {{text}}; border: none; border-radius: 5px;
--     padding: 6px 28px; min-width: 200px; font-weight: 600;
-- }
-- QDialog#StockConversionEntry QFrame#frameMode QPushButton:checked { background: {{primary}}; color: {{on.primary}}; }
-- QDialog#StockConversionEntry QFrame#frameMode QPushButton:disabled { color: {{text.muted}}; }
-- QDialog#StockConversionEntry QFrame#frameMode QPushButton:checked:disabled { background: {{primary.soft}}; color: {{primary}}; }
-- QDialog#StockConversionEntry QFrame#frameMode[nexTone="danger"] { border: 1px solid {{danger}}; }
--
-- /* Rights up front (user 11-28): "View only — …" under the modes. */
-- QDialog#StockConversionEntry QLabel#lblViewOnly[nexTone="warning"] {
--     background: {{warning.bg}}; color: {{warning}}; border-radius: 4px; padding: 4px 10px; font-weight: 600;
-- }
--
-- /* Section captions: "THE HEADER", "WHAT COMES OUT · …" red; their hints grey (pictures 4 / 5). */
-- QDialog#StockConversionEntry QLabel[nexRole="sectionCap"] { color: {{primary}}; font-weight: bold; font-size: 12px; }
-- QDialog#StockConversionEntry QLabel[nexRole="sectionHint"] { color: {{text.muted}}; font-size: 11px; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StockConversionEntry QLabel[cap="true"] */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StockConversionEntry QLineEdit#txtDocNo */
-- /* A header field the server named in a refusal (errors[].field) wears the danger border. */
-- QDialog#StockConversionEntry NexDateEdit[nexTone="danger"],
-- QDialog#StockConversionEntry NexDropdownSingle[nexTone="danger"] { border: 1px solid {{danger}}; border-radius: 4px; }
--
-- /* ── Make ────────────────────────────────────────────────────────────────── */
-- /* The yellow line note under the lines (picture 4): what the current line is made of, its cost, its RET. */
-- QDialog#StockConversionEntry QLabel#lblLineNote {
--     background: {{warning.bg}}; color: {{text}}; border: 1px solid {{warning}}; border-radius: 4px; padding: 6px 12px;
-- }
-- /* The short strip (picture 5, point 9): red, with "Make 45 · Alt+M" on its right. */
-- QDialog#StockConversionEntry QFrame#frameShort[nexTone="danger"] {
--     background: {{danger.bg}}; border: 1px solid {{danger}}; border-radius: 4px;
-- }
-- QDialog#StockConversionEntry QFrame#frameShort QLabel#lblShort { color: {{danger}}; font-weight: 600; }
-- QDialog#StockConversionEntry QPushButton#btnMakeFits {
--     background: {{surface}}; color: {{primary}}; border: 1px solid {{primary}}; border-radius: 4px; padding: 5px 18px; font-weight: 600;
-- }
-- QDialog#StockConversionEntry QPushButton#btnMakeFits:disabled { color: {{text.muted}}; border-color: {{border}}; }
--
-- /* The white cards: What goes in, Scrap, Cost (picture 4), and the Break's scrap + "where the cost goes" (picture 5). */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StockConversionEntry QFrame#frameInputs | QDialog#StockConversionEntry QFrame#frameScrap | QDialog#StockConversionEntry QFrame#frameCost | QDialog#StockConversionEntry QFrame#frameBreakScrap | QDialog#StockConversionEntry QFrame#frameWhere */
-- /* The amber expiry-cap line under What goes in (picture 4, point 15). */
-- QDialog#StockConversionEntry QLabel#lblExpiryNote[nexTone="warning"] { color: {{warning}}; font-size: 11px; }
-- QDialog#StockConversionEntry QLabel#lblScrapValueNote { color: {{text}}; font-size: 11px; }
-- /* The cost formula under the COST card (picture 4, point 18). */
-- QDialog#StockConversionEntry QLabel#lblCostFormula { color: {{text}}; font-size: 11px; }
--
-- /* ── Break ───────────────────────────────────────────────────────────────── */
-- QDialog#StockConversionEntry QFrame#frameWhere QLabel { color: {{text}}; }
-- QDialog#StockConversionEntry QFrame#frameWhere QLabel#lblWhereCap { color: {{primary}}; font-weight: bold; font-size: 12px; }
-- QDialog#StockConversionEntry QFrame#frameWhere QLabel#lblWhereOff[nexTone="warning"] { color: {{warning}}; font-weight: 600; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StockConversionEntry QFrame#frameWhere QLabel#lblWhereTotalCap | QDialog#StockConversionEntry QFrame#frameWhere QLabel#lblWhereTotal */
-- QDialog#StockConversionEntry QLabel#lblBreakScrapNote { color: {{text.muted}}; font-size: 11px; }
-- /* "Packing … does not come back: written off as packing loss" (picture 5): the amber strip. */
-- QDialog#StockConversionEntry QLabel#lblBreakNote[nexTone="warning"] {
--     background: {{warning.bg}}; color: {{warning}}; border: 1px solid {{warning}}; border-radius: 4px; padding: 6px 12px;
-- }
--
-- /* ── The footer ──────────────────────────────────────────────────────────── */
-- /* "Lines 4 · 2 inputs · 138 Packet · Made 5,414.16 · …" and the keys hint: one white bar (pictures 4 / 5). */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StockConversionEntry QFrame#frameSummary */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StockConversionEntry QLabel#lblSummary */
-- QDialog#StockConversionEntry QLabel#lblKeysHint { color: {{text.muted}}; font-size: 11px; }
-- /* The server's first refusal while typing (validate problems[]): red, beside the summary. */
-- QDialog#StockConversionEntry QLabel#lblProblems[nexTone="danger"] { color: {{danger}}; font-weight: 600; }
-- /* Save (post) is the filled button (picture 4 draws "Save & Post · Ctrl+Enter" filled; user 11-28 renamed it Save). */
-- QDialog#StockConversionEntry QPushButton#btnSave {
--     background: {{primary}}; color: {{on.primary}}; border: 1px solid {{primary}}; font-weight: bold;
-- }
-- QDialog#StockConversionEntry QPushButton#btnSave:hover { background: {{primary.hover}}; }
-- QDialog#StockConversionEntry QPushButton#btnSave:disabled {
--     background: {{primary.soft}}; color: {{text.muted}}; border-color: {{primary.soft.border}};
-- }
-- /* Cancel · Alt+X: the red outline of picture 4. */
-- QDialog#StockConversionEntry QPushButton#btnCancelDoc { color: {{danger}}; border: 1px solid {{danger}}; }
-- QDialog#StockConversionEntry QPushButton#btnCancelDoc:disabled { color: {{text.muted}}; border-color: {{border}}; }
--
-- /* ── The "Above the allowed loss" box (picture 4, point 20) ──────────────── */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StockConversionConfirmDialog */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#StockConversionConfirmDialog QLabel */
-- QDialog#StockConversionConfirmDialog QLabel#msgDetail { color: {{text.muted}}; font-size: 10px; }
--
-- /* ═══ DRAFT block (qt-screen, 2026-11-30): Purchase Order rework, Phase 1 — the shared pieces G2–G11, switched on for
--        the Purchase Order (menu 23) ONLY. v71 (2026-12-01): was the draft, appended at the END of v71
--        after the kit blocks (later rules win); checked against NexERP main 17a4e38 (build-v71/check_v71.txt). Dropped as
--        dead: G9's QLabel[nexRole="keyChip"] rule and its note (P3 removed the Ctrl+1/2/3 chips with the section
--        headings: plan §12). Tokens only.
--        Plan: purchase/plan-po-rework-2026-11-28.md §6.1 (G6, G7, G9, G10); pictures po_rework_mockup_5_quick_keys.png
--        (panel 5 "a refusal shows at its own field", panel 6 the Ctrl+1/2/3 chips) and po_rework_mockup_6_save_buttons.png
--        (the VIEW ONLY pill).
--        Code: NexERP main src/modules/purchase/order/purchase_order_entry.ui (QDialog#PurchaseOrderEntry),
--        src/shared/ui/txn/txn_field_errors.cpp (nexTone = "error" on a refused field's line edit and on a refused cell's
--        open editor).
--
--    What needs no rule here:
--    - Previous / Next (QToolButton#btnQuickPrev / #btnQuickNext, G10) sit in QFrame#frameQuick: v70's
--      "QDialog#PurchaseOrderEntry QFrame#frameQuick QToolButton" rules already draw them like the other quick icons
--      (chevron_left / chevron_right svgs, already in the resources).
--    - A refused GRID cell (G7) is painted by PurchaseInvoiceDelegate from the theme token: its box in the "error" tone =
--      the danger token (the token's own value). Only the cell's OPEN editor needs the rule below.
--    - The two save buttons (G3) keep their objectNames (btnSaveDraft, btnSave nexRole=primary): only the captions
--      changed ("Save Draft · Ctrl+S", "Save & Print · Ctrl+Enter").
--    - Greyed buttons (G6) are :disabled — the global rules. ═══ */
--
-- /* ── G7: a refusal outlined at its field (mockup 5, panel 5: Expected in a red box until it is changed) ─────────────
--    The mark sits on the field's own QLineEdit: txtCreditDays / txtContact / txtTerms / txtRemarks themselves, and the
--    input inside dateDoc / dateExpected (NexDateEdit) and ddSupplier / ddGodown / ddAgent (NexDropdownSingle).
--    2 px in the danger token; the padding gives the extra pixel back so the field does not grow. Kept when focused
--    (the cursor is put there). */
-- QDialog#PurchaseOrderEntry QLineEdit[nexTone="error"],
-- QDialog#PurchaseOrderEntry QLineEdit[nexTone="error"]:focus {
--     border: 2px solid {{danger}};
--     padding: 4px 6px;
-- }
-- /* a refused cell's open editor (the Barcode not found, a line's Ordered …): the in-cell editor has no border of its
--    own (v29 "QTableWidget QLineEdit"); the refused one gets the danger outline, as the painted cell had */
-- QDialog#PurchaseOrderEntry QTableWidget QLineEdit[nexTone="error"],
-- QDialog#PurchaseOrderEntry QTableWidget QLineEdit[nexTone="error"]:focus {
--     border: 2px solid {{danger}};
--     padding: 0px 2px;
-- }
--
-- /* ── G6: VIEW ONLY (mockup 6, ZT-PO-U1: a red-tinted pill before the status pill) ─────────────────────────────── */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseOrderEntry QLabel#lblViewOnly */
--
-- /* ═══ DRAFT block (qt-screen, 2026-12-01): Purchase Order rework, Phase 3a — the main screen in the Purchase Entry style.
--        v71 (2026-12-01): was the draft, appended at the END of v71, after the kit blocks and the P1 block (later rules
--        win); checked against NexERP main 17a4e38 (build-v71/check_v71.txt). Dropped as dead: the selector
--        "QFrame#frameFields QComboBox" of section 2's padding rule (the PO's header has no combo box). Tokens only, no
--        colour literals.
--        Plan: purchase/plan-po-rework-2026-11-28.md §6.3 and §12 (user 11-30: Purchase Entry style, no section headings);
--        picture purchase/po_rework_mockup_1_screen.png.
--        Code: NexERP main src/modules/purchase/order/purchase_order_entry.ui (QDialog#PurchaseOrderEntry). The rules copy
--        v51's Purchase Entry ones (QDialog#PurchaseInvoiceEntry …) onto the PO's objectNames, so the two screens look alike.
--
--    Can go from the live PO block (no widget carries them any more):
--    - QDialog#PurchaseOrderEntry QLabel[nexRole="sectionTitle"] / [nexRole="sectionHint"], QFrame#sectionRule,
--      QFrame#ruleHeader / #ruleLines / #ruleCharges (the THE HEADER / THE LINES / ESTIMATED CHARGES headings are gone)
--    - QDialog#PurchaseOrderEntry QLabel#lblHint (the hint line is gone: popups)
--    - QDialog#PurchaseOrderEntry QFrame#totalsStrip and its stripCap / stripValue / stripValueStrong rules (the money band
--      QFrame#frameTotals replaces the strip)
--    - block-po-rework-p1-1130.qss's QLabel[nexRole="keyChip"] (the Ctrl+1/2/3 chips are gone; the keys are on F1 only)
--
--    What needs no rule here:
--    - The charges grid's GST column (C21) and the lines' cells are painted by PurchaseInvoiceDelegate from the theme tokens
--      (the GST cell in the "muted" tone).
--    - The PO No box (QLineEdit#txtOurNo) typeable on a new order: the plain field look; read-only it keeps v70's
--      "QLineEdit:read-only" rule. ═══ */
--
-- /* 1. title band: the quick strip under the title, 32 × 32 icons (Purchase Entry COM-11) — v70's PO rule pads 3px 8px,
--       which squeezes an 18 px icon in a 32 px button */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseOrderEntry QFrame#frameQuick */
-- QDialog#PurchaseOrderEntry QFrame#frameQuick QToolButton { border: 1px solid {{border}}; border-radius: 6px; padding: 2px; background: {{surface}}; }
-- QDialog#PurchaseOrderEntry QFrame#frameQuick QToolButton:hover { background: {{surface.alt}}; }
-- QDialog#PurchaseOrderEntry QFrame#frameQuick QToolButton:disabled { background: {{surface.alt}}; border: 1px solid {{surface.alt}}; }
-- QDialog#PurchaseOrderEntry QLabel#lblAudit { color: {{text.muted}}; font-size: 11px; padding: 0px; }
--
-- /* 2. header: 3 rows × 4 pairs with no vertical gap; the fields 27 px as Purchase Entry's (PE-30) */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseOrderEntry QFrame#frameFields */
-- QDialog#PurchaseOrderEntry QFrame#frameFields QLabel[cap="true"] { color: {{text.muted}}; padding-right: 2px; }
-- QDialog#PurchaseOrderEntry QFrame#frameFields QLineEdit { padding-top: 3px; padding-bottom: 3px; }
--
-- /* 3. the pills row (§6.3, mockup 1 callout 3): GSTIN · tax mode · "n pending POs ▸" */
-- QDialog#PurchaseOrderEntry QWidget#framePills QLabel[nexRole="pill"] { font-size: 11px; font-weight: bold; padding: 2px 10px; border-radius: 10px; background: {{surface}}; border: 1px solid {{border}}; color: {{text}}; }
-- QDialog#PurchaseOrderEntry QWidget#framePills QLabel[nexRole="pill"][nexTone="neutral"] { background: {{surface.alt}}; }
-- QDialog#PurchaseOrderEntry QWidget#framePills QLabel[nexRole="pill"][nexTone="teal"] { background: {{success.bg}}; color: {{success}}; border: none; padding: 3px 10px; }
-- QDialog#PurchaseOrderEntry QWidget#framePills QLabel[nexRole="pill"][nexTone="warning"] { background: {{warning.bg}}; color: {{warning}}; border: none; padding: 3px 10px; }
-- QDialog#PurchaseOrderEntry QWidget#framePills QLabel[nexRole="pill"][nexTone="danger"] { background: {{danger.bg}}; color: {{danger}}; border: none; padding: 3px 10px; }
-- QDialog#PurchaseOrderEntry QWidget#framePills QLabel[nexRole="pill"][nexTone="info"] { background: {{info.bg}}; color: {{info}}; border: none; padding: 3px 10px; }
-- /* the pending pill is a link: click / Ctrl+L */
-- QDialog#PurchaseOrderEntry QWidget#framePills QLabel#lblPendingPos:hover { color: {{primary}}; text-decoration: underline; }
--
-- /* 4. the lines: two-line headings with a tight padding, 24 px rows (Purchase Entry D30) — this grid only */
-- QDialog#PurchaseOrderEntry NexTable#tblLines QHeaderView::section:horizontal { padding-top: 1px; padding-bottom: 1px; }
-- QDialog#PurchaseOrderEntry NexTable#tblLines { qproperty-rowHeight: 24; }
--
-- /* 5. the context line under the lines (PurchaseItemStrip, Purchase Entry's): one line, cut, never wrapped */
-- QDialog#PurchaseOrderEntry QLabel#lblItemContext { background: {{surface.alt}}; color: {{text}}; font-size: 12px; padding: 3px 12px; border-radius: 4px; }
-- QDialog#PurchaseOrderEntry QLabel#lblItemContext[nexTone="empty"] { color: {{text.muted}}; }
--
-- /* 6. the charges' GST strip (C21): "GST on charges 6.00 · before-tax 100.00 is taxed inside the lines · our own …" */
-- QDialog#PurchaseOrderEntry QLabel#lblChargesGst { background: {{surface.alt}}; color: {{text.muted}}; font-size: 11px; padding: 3px 10px; border: 1px solid {{border}}; border-radius: 4px; }
--
-- /* 7. the money band (C23, Purchase Entry's frameTotals): PO TOTAL large, the lines, the GST split | the charges, and on a
--       confirmed order the Received / Pending / Short-closed pills */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseOrderEntry QWidget#frameMoney */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseOrderEntry QFrame#frameTotals */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseOrderEntry QFrame#frameTotals QLabel */
-- /* v80 FOLLOW-UP 17-12 (gate-v79 section 5; roles-kit/README.txt): this frame's labels carry the form's own values (totalCap, totalValue, netValue, itcPill - B2's held H7
--    rules below), so no role rule reaches them; since v79 folded the part above, their palette's Window / Base was the
--    application default (0 px: a QLabel paints no background unless it autofills). This gives them the role clearBg's
--    background-color:transparent, scoped to the frame: v78's background on v78's widgets exactly, under every held
--    role / tone rule of the frame, (2,1,3) and up, so the pills keep theirs (build-v80/check_v80.txt section F). */
-- QDialog#PurchaseOrderEntry QFrame#frameTotals QLabel { background-color: transparent; }
-- QDialog#PurchaseOrderEntry QFrame#frameTotals QLabel[nexRole="totalCap"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#PurchaseOrderEntry QFrame#frameTotals QLabel#lblPoTotalCap { font-weight: bold; letter-spacing: 1px; }
-- QDialog#PurchaseOrderEntry QFrame#frameTotals QLabel[nexRole="netValue"] { color: {{text}}; font-size: 20px; font-weight: bold; }
-- QDialog#PurchaseOrderEntry QFrame#frameTotals QLabel[nexRole="totalValue"] { color: {{text}}; }
-- /* an edit waits for the server: the band shows the grid's own figures, muted */
-- QDialog#PurchaseOrderEntry QFrame#frameTotals QLabel[nexRole="totalValue"][nexTone="muted"] { color: {{text.muted}}; }
-- QDialog#PurchaseOrderEntry QFrame#frameTotals QLabel[nexRole="itcPill"] { font-size: 11px; font-weight: bold; padding: 2px 8px; border-radius: 9px; }
-- QDialog#PurchaseOrderEntry QFrame#frameTotals QLabel[nexRole="itcPill"][nexTone="good"] { background: {{success.bg}}; color: {{success}}; }
-- QDialog#PurchaseOrderEntry QFrame#frameTotals QLabel[nexRole="itcPill"][nexTone="warn"] { background: {{warning.bg}}; color: {{warning}}; }
-- QDialog#PurchaseOrderEntry QFrame#frameTotals QLabel[nexRole="itcPill"][nexTone="muted"] { background: {{surface}}; color: {{text.muted}}; border: 1px solid {{border}}; }
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseOrderEntry QFrame#frameTotals QFrame#totalsRule */
--
-- /* 8. the find-by-number pick list (C17): two or more orders with the same last digits */
-- QDialog#poFindPickDialog QListWidget#lstFoundOrders { font-family: monospace; }
--
-- /* ═══ DRAFT block (qt-screen, 2026-12-01): Purchase Order rework, Phase 3b — the three windows. v71 (2026-12-01): was the draft,
--        appended at the END of v71, after the P3a block (later rules win); checked against NexERP main 17a4e38
--        (build-v71/check_v71.txt). Tokens only, no colour literals.
--        Plan: purchase/plan-po-rework-2026-11-28.md §6.7 (pending orders), §6.8 (History), §6.9 (last purchases).
--        Pictures: purchase/po_rework_mockup_2_pending_orders.png, _3_history.png, _4_last_purchases.png.
--
--    What needs no rule here:
--    - History (C16 / C19) is the shared QDialog#TxnHistoryDialog (v16 + the notes-89 audit view): the Timeline tab is its
--      trail grid, the Revisions tab its TxnAuditPanel, Received against a grid tab (NexApiTableView#tblHistoryGrid230). The
--      Timeline's "What happened" pills are TxnRowDelegate's, coloured from the badge palette.
--    - The pending-orders lists' late Expected / Age (danger) and Pending (warning) are painted from the theme tokens by the
--      cell delegate (PurchaseInvoiceDelegate::toneText); the Last purchases "CHEAPEST" chip likewise (success / success.bg).
--    - Without these rules both windows still read right: the app-wide dlgTitle / dlgMuted / primary-button rules apply. ═══ */
--
-- /* 1. Pending orders — QDialog#PurchaseOrderPendingDialog (purchase_order_pending_dialog.ui): white card, the two section
--       captions in the primary tone (mockup 2: ORDERS · PENDING LINES), the summaries beside them muted, the footer rule */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseOrderPendingDialog */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PurchaseOrderPendingDialog QLabel#lblTitle */
-- QDialog#PurchaseOrderPendingDialog QLabel#lblSubtitle { color: {{text.muted}}; font-size: 12px; padding-bottom: 6px; }
-- QDialog#PurchaseOrderPendingDialog QLabel[nexRole="sectionCap"] { color: {{primary}}; font-weight: bold; font-size: 11px; letter-spacing: 0.5px; }
-- QDialog#PurchaseOrderPendingDialog QLabel#lblOrdersSummary,
-- QDialog#PurchaseOrderPendingDialog QLabel#lblLinesSummary { color: {{text.muted}}; font-size: 11px; }
-- QDialog#PurchaseOrderPendingDialog QLabel#lblLinesNote { color: {{text.muted}}; font-size: 11px; padding-top: 2px; }
-- QDialog#PurchaseOrderPendingDialog QFrame#frameFooter { border: none; border-top: 1px solid {{border}}; }
-- QDialog#PurchaseOrderPendingDialog QLabel#lblFooterHint { color: {{text.muted}}; font-size: 11px; }
-- QDialog#PurchaseOrderPendingDialog NexTable { qproperty-rowHeight: 24; }
-- /* PurchaseSourceDialog (v83): GRNs and POs waiting for a bill (Purchase Entry). As the PO's Pending orders rules above. */
-- QDialog#PurchaseSourceDialog QLabel[nexRole="sectionCap"] { color: {{primary}}; font-weight: bold; font-size: 11px; letter-spacing: 0.5px; }
-- QDialog#PurchaseSourceDialog QLabel[nexRole="dlgMuted"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#PurchaseSourceDialog QLabel#lblTicked { color: {{text}}; font-size: 13px; font-weight: bold; }
-- QDialog#PurchaseSourceDialog QFrame#frameFooter { border: none; border-top: 1px solid {{border}}; }
-- QDialog#PurchaseSourceDialog NexTable { qproperty-rowHeight: 24; }
-- QDialog#PurchaseSourceDialog NexTable#tblSourceDocuments::indicator { width: 13px; height: 13px; border: 1px solid {{text.muted}}; border-radius: 2px; background: {{surface}}; }
-- QDialog#PurchaseSourceDialog NexTable#tblSourceDocuments::indicator:checked { background: {{primary}}; border-color: {{on.primary}}; image: url(:/resources/assets/icons/check_white.svg); }
--
-- /* 2. Last purchases — QDialog#PurchaseItemHistoryDialog with the PO's options (purchase_quick.cpp, COM-04 extended): the
--       subtitle, RATE BY SUPPLIER / EVERY BILL captions and their muted notes, the footer buttons (Take into line n primary) */
-- QDialog#PurchaseItemHistoryDialog QLabel#lblHistorySubtitle { color: {{text.muted}}; font-size: 12px; padding-bottom: 4px; }
-- QDialog#PurchaseItemHistoryDialog QLabel[nexRole="sectionCap"] { color: {{primary}}; font-weight: bold; font-size: 11px; letter-spacing: 0.5px; padding-top: 6px; }
-- QDialog#PurchaseItemHistoryDialog QLabel#lblRatesSub,
-- QDialog#PurchaseItemHistoryDialog QLabel#lblBillsSub { color: {{text.muted}}; font-size: 11px; padding-top: 6px; }
-- QDialog#PurchaseItemHistoryDialog QPushButton#btnTakeLine,
-- QDialog#PurchaseItemHistoryDialog QPushButton#btnOpenBill,
-- QDialog#PurchaseItemHistoryDialog QPushButton#btnHistoryClose { min-height: 28px; padding: 2px 14px; }
--
-- /* ═══ v71 fixes (2026-12-01, the user's answers to the v71 kit's questions): two rules that correct how the blocks
--        above play together. Tokens only. Checked against NexERP main 17a4e38 (build-v71/check_v71.txt, look/probe_v71.txt).
--    1. A refused PO header field keeps the unmarked height. P3's "QFrame#frameFields QLineEdit" (padding-top / -bottom
--       3px, specificity 2-0-3) beats P1's refused-field rule (padding 4px 6px, 1-1-2), so the 2 px danger border made a
--       refused field 2 px taller (29 px against 27). 2 px border + 2 px padding = 1 px + 3 px; the left / right padding
--       stay P1's. Specificity 2-1-3 also beats P1's :focus rule (1-2-2): no :focus twin needed.
--    2. The Last purchases footer buttons (P3b): Qt reads a style sheet's min-height as the CONTENT height, so P3b's
--       "min-height: 28px; padding: 2px 14px" drew 34 px buttons (28 + 2 x 2 padding + 2 x 1 border); mockup 4 draws
--       them 28 px tall: min-height 22px. ═══ */
-- QDialog#PurchaseOrderEntry QFrame#frameFields QLineEdit[nexTone="error"] { padding-top: 2px; padding-bottom: 2px; }
-- QDialog#PurchaseItemHistoryDialog QPushButton#btnTakeLine,
-- QDialog#PurchaseItemHistoryDialog QPushButton#btnOpenBill,
-- QDialog#PurchaseItemHistoryDialog QPushButton#btnHistoryClose { min-height: 22px; }
--
-- /* ═══ DRAFT block (qt-screen, 2026-12-01): Item card (menu 29) — the "Sticker, expiry and scrap" section.
--        v72 (2026-12-02): was the draft, appended at the END of v72 after v71's rules (later rules win); checked
--        against NexERP main f62d157 (build-v72/check_v72.txt). Dropped as dead: the selector "QFrame#ruleStickerExpiryScrap
--        *" of the rule's colour rule (the rule is a plain HLine with no child). Tokens only: the info / border tokens
--        are the values v71 already uses for the card's other headings (#2563EB / #E5E7EB in all three themes), the
--        text.muted token as v71's lblScrapRate:disabled rule.
--
--    Code: NexERP main src/modules/inventory/master/items/item_entry.ui (QDialog#ItemEntry):
--    - a new section under Basic Information, before Unit Conversion: QWidget#wgtStickerExpiryScrapHeading
--      (sectionKey sticker_expiry_scrap) holding QLabel#lblStickerExpiryScrapHeading "Sticker, expiry and scrap" and
--      QFrame#ruleStickerExpiryScrap — the same shape as wgtBasicInfoHeading_2 / lblBasicInfoHeading_2 / ruleBasicInfo_2.
--      v71 styles each of the card's headings by its own objectName, so without this block the new heading paints as a
--      plain label and a dark rule.
--    - three rows under it, the tick first: Sticker + Design, Has expiry + Shelf life (days) + Alert before (days),
--      Scrap + Scrap rate + Scrap of. A row's fields are DISABLED until its tick is on. v71 already mutes the two scrap
--      labels when disabled (lblScrapRate / lblScrapOf); the other three labels get the same rule here.
--
--    Dead in v71 since this change: "QDialog#ItemEntry QLineEdit#txtCanMakeNow" in the kit phase 1 A block — the Made
--    from tab's "Can make now" box was removed (user, 2026-12-01). v72 keeps v71's text unchanged (append only): the
--    selector matches nothing. ═══ */
--
-- /* ── The section heading: as Primary Information / Basic Information ── */
-- QDialog#ItemEntry QLabel#lblStickerExpiryScrapHeading { color: {{info}}; letter-spacing: 0.3px; }
-- /* v78 (B1): folded into its role (roles-kit/build_batch.py): QDialog#ItemEntry QFrame#ruleStickerExpiryScrap */
--
-- /* ── A row's labels greyed with its fields until the tick is on (as v71's Scrap rate / Scrap of) ── */
-- QDialog#ItemEntry QLabel#lblStickerDesign:disabled,
-- QDialog#ItemEntry QLabel#lblExpiryDays:disabled,
-- QDialog#ItemEntry QLabel#lblIntimateBeforeDays:disabled { color: {{text.muted}}; }
--
-- /* ═══ DRAFT block (qt-screen, 2026-12-02): PO round 2 + GRN batch, Phase 1 (plan purchase/plan-po-grn-batch-2026-12-02.md).
--        v72 (2026-12-02): was the draft, appended at the END of v72 after v71's PO P3 block, its "v71 fixes" and the
--        item card block (later rules win); checked against NexERP main f62d157 (build-v72/check_v72.txt). Tokens only,
--        no colour literals.
--
--    1. P1 (user 12-02: "increase header widget height as like in purchase return … supplier dropdown is very small"):
--       the PO header's fields are 27 px because v71's PO P3 block section 2 pads them 3px top / bottom
--       ("QDialog#PurchaseOrderEntry QFrame#frameFields QLineEdit { padding-top: 3px; padding-bottom: 3px; }", copied from
--       Purchase Entry PE-30). Purchase Return's header has no such rule: its fields take the template's global
--       "QLineEdit { padding: 5px 7px; }" and are 31 px (measured offscreen on v71: PR ddSupplier / txtBill / dateDoc 31,
--       PO ddSupplier / dateDoc / txtContact 27). The rule below gives the PO's header fields the same 5 px, so every one
--       (Supplier, PO Date, Expected, PO No, Deliver to, Agent, Contact, Credit days, Terms, Remarks — the line edits inside
--       NexDropdownSingle / NexDateEdit included) is 31 px, as Purchase Return's. The header's own row gap stays as the .ui
--       has it (0, Purchase Entry PE-10): only the fields grow. Out-ranks v71's section-2 padding rule (the same selector,
--       later wins); v72 keeps v71's text unchanged (append only).
--       The "v71 fixes" rule 1 (a refused field keeps the unmarked height: 2 px danger border + 2 px padding) moves with it:
--       2 px border + 4 px padding = 1 px + 5 px, so a refused field stays 31 px.
--       Code: NexERP main src/modules/purchase/order/purchase_order_entry.ui (QFrame#frameFields), no code change.
--
--    2. G6 on the GRN (round 2, the PO's pieces on the GRN): the VIEW ONLY pill, QLabel#lblViewOnly before the status pill
--       in src/modules/purchase/grn/grn_entry.ui (QDialog#GrnEntry), shown only for a user who may only look — the PO's
--       rule (v71 block-po-rework-p1-1130, "G6: VIEW ONLY") copied onto the GRN's objectName. Without it the pill paints as
--       a plain label.
--
--    What needs no rule here:
--    - The GRN's new quick icons (QToolButton#btnQuickOpenPo, #btnQuickItemLedger) and the PO's #btnQuickItemLedger sit in
--      QFrame#frameQuick: v71's frameQuick QToolButton rules already style every button there.
--    - The GRN's Vehicle / Driver are NexDropdownSingle now (#ddVehicle, #ddDriver, were QLineEdit #txtVehicleNo /
--      #txtDriver): their inner line edit takes the global QLineEdit rule, 31 px like the GRN's other header fields.
--    - The header's right-click "Reset widths" (QMenu#nexHeaderMenu, the existing rule). ═══ */
--
-- /* ── 1. P1: the PO header's fields as tall as Purchase Return's (31 px) ── */
-- QDialog#PurchaseOrderEntry QFrame#frameFields QLineEdit { padding-top: 5px; padding-bottom: 5px; }
-- QDialog#PurchaseOrderEntry QFrame#frameFields QLineEdit[nexTone="error"] { padding-top: 4px; padding-bottom: 4px; }
--
-- /* ── 2. G6 on the GRN: VIEW ONLY (as the PO's) ── */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#GrnEntry QLabel#lblViewOnly */
--
-- /* ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
--    Pending GRNs (menu 310) + Purchase Entry's GRN-line list — v73 (2026-12-12): was the draft block (qt-screen,
--    2026-12-02; mockup share/purchase/grn_pending_mockup_v3.png), appended at the END of v73 after v72's rules (later
--    rules win); checked against NexERP main a7db951 (build-v73/check_v73.txt). Every colour is a token; the same look as
--    the Pending Deliveries desk (QDialog#PendingDeliveriesEntry) where the parts are the same.
--    ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════ */
--
-- /* 1. The desk — QDialog#PendingGrnsEntry (pending_grns_entry.ui) */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PendingGrnsEntry | QWidget QDialog#PendingGrnsEntry */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PendingGrnsEntry QLabel#lblFormTitle */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PendingGrnsEntry QLabel#lblSubtitle */
-- /* the tabs: Lines · Item-wise, underlined when chosen (callout 2) */
-- QDialog#PendingGrnsEntry QPushButton#btnTabLines,
-- QDialog#PendingGrnsEntry QPushButton#btnTabItems { border: none; border-bottom: 2px solid transparent; background: transparent; padding: 6px 14px; font-weight: bold; color: {{text.muted}}; }
-- QDialog#PendingGrnsEntry QPushButton#btnTabLines:checked,
-- QDialog#PendingGrnsEntry QPushButton#btnTabItems:checked { color: {{primary}}; border-bottom: 2px solid {{primary}}; }
-- /* the left panel: SUPPLIERS / STOCK BY GODOWN captions, the item · unit beside the second */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PendingGrnsEntry QLabel#lblSuppliersCaption | QDialog#PendingGrnsEntry QLabel#lblStockCaption */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PendingGrnsEntry QLabel#lblStockItem */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PendingGrnsEntry QFrame#frameLeft */
-- /* the filter row: plain captions, no frame (callout 6) */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PendingGrnsEntry QFrame#frameFilters */
-- QDialog#PendingGrnsEntry QFrame#frameFilters QLabel { color: {{text.muted}}; font-size: 12px; background: transparent; }
-- /* v83: no transparent background on a check box: it hides the box outline */
-- QDialog#PendingGrnsEntry QFrame#frameFilters QCheckBox { color: {{text}}; }
-- /* the two foot rows under the lines (callout 14): row 1 Total (grey), row 2 Ticked (the warning fill; its text is the
--    delegate's danger tone). The grid alternates its two rows, so the pair below IS the two rows' fill. */
-- QDialog#PendingGrnsEntry NexTable#tblLinesTotals { background: {{surface.alt}}; alternate-background-color: {{warning.bg}}; font-weight: bold;
--                                                    border-top: none; gridline-color: {{border}}; }
-- /* no frame above the buttons (v3) */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#PendingGrnsEntry QFrame#frameButtons */
-- QDialog#PendingGrnsEntry QFrame#frameButtons QPushButton:disabled { color: {{text.muted}}; }
--
-- /* 2. GRNI books — QDialog#GrnPendingBooksDialog (built in pending_grns_entry.cpp; callout 20) */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#GrnPendingBooksDialog */
-- QDialog#GrnPendingBooksDialog QLabel#lblBooksTitle { color: {{primary}}; font-weight: bold; font-size: 13px; padding-bottom: 8px; border-bottom: 1px solid {{border}}; }
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#GrnPendingBooksDialog QLabel#lblBooksCap */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#GrnPendingBooksDialog QLabel#lblBooksAmount | QDialog#GrnPendingBooksDialog QLabel#lblBooksList | QDialog#GrnPendingBooksDialog QLabel#lblBooksDifference */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#GrnPendingBooksDialog QLabel#lblBooksDifference[nexTone="success"] */
-- /* v79 (B2): folded into its role (roles-kit/build_batch.py): QDialog#GrnPendingBooksDialog QLabel#lblBooksDifference[nexTone="danger"] */
--
-- /* 3. Purchase Entry's GRN-line list under the Item cell — QDialog#PurchaseGrnLinePicker (purchase_grn_line_picker.cpp;
--    callout 22): a tool popup with a shadow-less border, the list the grids' look */
-- QDialog#PurchaseGrnLinePicker { background-color: {{surface}}; border: 1px solid {{border}}; }
-- QDialog#PurchaseGrnLinePicker QLineEdit#txtGrnLineFind { border: 1px solid {{primary}}; border-radius: 4px; padding: 3px 6px; }
--
-- /* Not covered by tokens today (deviations named in the qt-screen report, no code paints them):
--    - the cream fill of a TICKED line and of the SUPPLIER NOT KNOWN rows, the lilac fill of an ON DRAFT BILL row — a row
--      fill needs a per-row property the grid does not have; the text tones (warning / info) carry the meaning;
--    - the purple of ON DRAFT BILL — drawn with the existing "info" token. A "draft" token (purple) would match the mockup. */
--
-- /* ═══ DRAFT block (qt-screen, 2026-12-09): kit phase 1, Phase B2 — To Pack (menu 42) and the Make's stickers (S-P3).
--        v73 (2026-12-12): was the draft, appended at the END of v73 after v72's rules (which hold
--        block-kit-p1-b1-1128.qss) and the Pending GRNs block (later rules win); checked against NexERP main a7db951 (build-v73/check_v73.txt).
--        Tokens only.
--        Plan: inventory/kit-repack/plan-kit-phase-1-2026-11-27.md §14.3 items 1, 2 and 5; picture
--        kit_repack_mockup_7_to_pack.png (v3, the top half).
--        Code: NexERP main src/modules/inventory/stock/topack/to_pack_entry.ui (QDialog#ToPackEntry) and
--        src/modules/inventory/stock/conversion/stock_conversion_entry.ui (lblStickerState, btnStickers).
--
--    What needs no rule here:
--    - The To Pack grid (tblPacks) takes the NexTable rules. Its tones are painted by PurchaseInvoiceDelegate from the
--      theme tokens: Input available and Note amber (the warning token, the input makes only part) or red (the danger token, no
--      input). The Pick column is the style's check indicator.
--    - Repack selected · Enter carries nexRole="primary" in the .ui: the global QPushButton[nexRole="primary"] rules.
--    - The other buttons take the global QPushButton rules; the dropdowns and the check box take theirs.
--    - The Print Designer's new warnings line is one more QLabel#issueLine (the dialog's existing rule).
--    - Sticker Printing's preview title only gains " · 2 warnings" text (QLabel#lblPreviewTitle, its existing rule).
--
--    Not possible from the template (mockup deviations, reported): the Input name in bold and the thin line between
--    inputs are per-cell / per-row looks a QSS rule cannot reach in a NexTable. If wanted, they need a delegate
--    qproperty (e.g. NexTable { qproperty-strongWeight: 700; }) — a code change for a later step. ═══ */
--
-- /* ── To Pack: the screen ──────────────────────────────────────────────────── */
-- QDialog#ToPackEntry { background-color: {{primary.softer}}; }
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#ToPackEntry QLabel#lblFormTitle */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#ToPackEntry QLabel#lblSubtitle */
--
-- /* The tab "To pack (Ctrl+1)" (one tab in B2; "Made at the bill (Ctrl+2)" comes in phase C), as picture 7 draws it. */
-- QDialog#ToPackEntry QPushButton#btnTabToPack {
--     background: {{surface.alt}}; color: {{text.muted}}; border: 1px solid {{border}};
--     border-bottom: none; border-top-left-radius: 6px; border-top-right-radius: 6px; padding: 7px 20px;
-- }
-- QDialog#ToPackEntry QPushButton#btnTabToPack:checked { background: {{surface}}; color: {{text}}; font-weight: 600; }
--
-- /* The filter row: Branch (read only), Shelf godown, Group, Show every pack, Refresh · F5. */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#ToPackEntry QFrame#frameFilters QLabel */
-- /* v83: no transparent background on a check box: it hides the box outline */
-- QDialog#ToPackEntry QFrame#frameFilters QCheckBox { color: {{text}}; }
-- QDialog#ToPackEntry QLineEdit#txtBranch { background: {{surface.alt}}; color: {{text}}; }
--
-- /* The yellow summary strip (picture 7, point 7): what Enter opens. */
-- QDialog#ToPackEntry QLabel#lblStrip {
--     background: {{warning.bg}}; color: {{text}}; border: 1px solid {{warning}}; border-radius: 4px; padding: 6px 12px;
-- }
--
-- /* "F1 keys · Space ticks or unticks the row" */
-- /* v80 (B5): folded into its role (roles-kit/build_batch.py): QDialog#ToPackEntry QLabel#lblKeysHint */
--
-- /* ── Stock Conversion (menu 43): the Make's sticker pill beside the status (as the bill / receipt, SM2-2) ───── */
-- QDialog#StockConversionEntry QLabel#lblStickerState {
--     font-size: 11px; font-weight: bold; padding: 3px 12px; border-radius: 10px;
--     color: {{warning}}; background: {{warning.bg}};
-- }
-- /* "Stickers · not printed" / "Stickers · part 20 of 35" — amber */
-- QDialog#StockConversionEntry QLabel#lblStickerState[nexTone="notprinted"],
-- QDialog#StockConversionEntry QLabel#lblStickerState[nexTone="part"] { color: {{warning}}; background: {{warning.bg}}; }
-- /* "Stickers · printed" — green */
-- QDialog#StockConversionEntry QLabel#lblStickerState[nexTone="printed"] { color: {{success}}; background: {{success.bg}}; }
-- /* Stickers · Ctrl+Shift+P in the footer takes the global QPushButton rules (no rule needed). */
--
-- /* ═══ DRAFT block (qt-screen, 2026-12-12): Master import — MasterImportDialog (Customer Import, menu 313, and Supplier
--        Import, menu 314: one dialog, objectName "MasterImportDialog" for every master's import). The rules of
--        theme/v73-pending-customer-import.md ("Rules wanted in v73", written 2026-12-05), unchanged. v73 (2026-12-12):
--        appended at the END of v73 after v72's rules and the two other v73 blocks (later rules win); checked against NexERP main a7db951 (build-v73/check_v73.txt).
--        Tokens only; every token is one v72 already uses.
--        Code (the same commit as the template that carries this block): NexERP src/shared/ui/import/
--        master_import_dialog.ui — nexRole "importTile" on the five btnTile* buttons; master_import_dialog.cpp — the
--        Duplicates tile's words take nexBadge "info" (was "progress"), and a missing default in "Blank cells take" is a
--        read-only QLineEdit "—" with nexTone "warning" (was a badgeHead QLabel). ═══ */
--
-- /* The count tiles: QPushButton[nexRole="importTile"] (checkable, autoExclusive); their words are a QLabel badgeHead
--    inside. The PNG (sales/customer_import_ui_mockup_v1.png): a white card, the selected one framed in primary. */
-- QDialog#MasterImportDialog QPushButton[nexRole="importTile"] {
--     background-color: {{surface}};
--     border: 1px solid {{border}};
--     border-radius: 6px;
--     padding: 0px;
-- }
-- QDialog#MasterImportDialog QPushButton[nexRole="importTile"]:hover { border-color: {{primary.soft.border}}; }
-- QDialog#MasterImportDialog QPushButton[nexRole="importTile"]:checked {
--     background-color: {{surface}};
--     border: 2px solid {{primary}};
-- }
--
-- /* A missing default in "Blank cells take": the same box as its neighbours, in amber */
-- QDialog#MasterImportDialog QLineEdit[nexTone="warning"] {
--     color: {{warning}};
--     background-color: {{warning.bg}};
--     border-color: {{warning}};
-- }
--
-- /* The badge family's missing "info" tone (generic, beside neutral / progress / success / warning / danger / locked) */
-- QLabel[nexRole="badgePill"][nexBadge="info"] { background: {{info.bg}}; color: {{info}}; border-radius: 7px; padding: 1px 8px; font-weight: 600; font-size: 10px; }
-- QLabel[nexRole="badgeText"][nexBadge="info"] { color: {{info}}; font-weight: 600; }
-- QLabel[nexRole="badgeHead"][nexBadge="info"] { background: {{info.bg}}; color: {{info}}; border-radius: 6px; padding: 6px 10px; font-weight: 600; }
--
-- /* ═══ Ask NexERP extras block (qt-screen, 2026-12-13) — menu 315, plan-ask-nexerp-2026-12-13 P2b, mockup
--        admin/ai-assistant/ask_nexerp_mockup_v2.png. v74: appended at the END after v73's rules. Theme house rule (v73): the
--        form's own look only, every selector starts with its root (QDialog#AskNexerpEntry, and the two popups
--        QDialog#AskSaveDialog / QDialog#AskCatalogueDialog), tokens only, appended at the END of v74 by
--        build-v74/build_v74.py. Everything else on the page is shared roles already in v73: dlgTitle, dlgMuted,
--        caption, badgePill / badgeHead / badgeText + nexBadge, primary, danger, toolbarRule.
--        One NEW role name is used inside this block only: QPushButton[nexRole="tryChip"] (the "Try:" chips). If a second
--        form wants chips, lift it to a shared "chip" role (proposal in the qt-screen report). ═══ */
--
-- /* ── page ─────────────────────────────────────────────────────────────── */
-- QDialog#AskNexerpEntry { background: {{surface}}; }
--
-- /* Left pane: the page grey, a rule on its right (mockup: Recent / Saved column) */
-- QDialog#AskNexerpEntry QFrame#frmLeft {
--     background: {{surface}};
--     border: none;
--     border-right: 1px solid {{border}};
-- }
-- QDialog#AskNexerpEntry QPushButton#btnNew {
--     background: {{surface}};
--     color: {{text}};
--     border: 1px solid {{border}};
--     border-radius: 4px;
--     padding: 7px 12px;
--     font-weight: 600;
-- }
-- QDialog#AskNexerpEntry QPushButton#btnNew:hover { background: {{primary.softer}}; border-color: {{primary.soft.border}}; }
-- QDialog#AskNexerpEntry QPushButton#btnNew:focus { border-color: {{primary}}; }
--
-- /* RECENT / SAVED REPORTS: the caption in the brand colour, the hint small and monospace (mockup) */
-- QDialog#AskNexerpEntry QLabel#lblRecentCap,
-- QDialog#AskNexerpEntry QLabel#lblSavedCap { color: {{primary}}; font-size: 11px; font-weight: 700; }
-- QDialog#AskNexerpEntry QLabel#lblRecentHint,
-- QDialog#AskNexerpEntry QLabel#lblSavedHint { color: {{text.muted}}; font-size: 10px; font-family: 'DejaVu Sans Mono', monospace; }
-- QDialog#AskNexerpEntry QLabel#lblSavedNote { font-size: 11px; }
--
-- /* The two lists: rows drawn by the screen's two-line delegate on the style's item background.
--    selection-color = the delegate's text on a selected row (palette HighlightedText). */
-- QDialog#AskNexerpEntry QListWidget#lstRecent,
-- QDialog#AskNexerpEntry QListWidget#lstSaved {
--     background: transparent;
--     border: none;
--     outline: 0;
--     color: {{text}};
--     selection-color: {{text}};
--     selection-background-color: {{primary.softer}};
-- }
-- QDialog#AskNexerpEntry QListWidget#lstRecent::item,
-- QDialog#AskNexerpEntry QListWidget#lstSaved::item { border: none; border-left: 3px solid transparent; border-radius: 4px; }
-- QDialog#AskNexerpEntry QListWidget#lstRecent::item:hover,
-- QDialog#AskNexerpEntry QListWidget#lstSaved::item:hover { background: {{surface.alt}}; }
-- QDialog#AskNexerpEntry QListWidget#lstRecent::item:selected,
-- QDialog#AskNexerpEntry QListWidget#lstSaved::item:selected {
--     background: {{primary.softer}};
--     border-left: 3px solid {{primary}};
-- }
-- QDialog#AskNexerpEntry QListWidget#lstRecent:disabled,
-- QDialog#AskNexerpEntry QListWidget#lstSaved:disabled { color: {{text.muted}}; }
--
-- /* ── the ask box: one framed strip, the box borderless inside (mockup: the brand border) ── */
-- QDialog#AskNexerpEntry QFrame#frmAsk {
--     background: {{surface}};
--     border: 2px solid {{primary}};
--     border-radius: 8px;
-- }
-- QDialog#AskNexerpEntry QFrame#frmAsk:disabled { border-color: {{border}}; background: {{surface.alt}}; }
-- QDialog#AskNexerpEntry QLineEdit#txtAsk {
--     background: transparent;
--     border: none;
--     padding: 6px 8px;
--     font-size: 15px;
--     color: {{text}};
-- }
-- QDialog#AskNexerpEntry QLineEdit#txtAsk:disabled,
-- QDialog#AskNexerpEntry QLineEdit#txtAsk[readOnly="true"] { color: {{text.muted}}; }
-- QDialog#AskNexerpEntry QToolButton#btnMic {
--     background: {{surface.alt}};
--     border: 1px solid {{border}};
--     border-radius: 17px;
--     min-width: 34px; max-width: 34px; min-height: 34px; max-height: 34px;
--     qproperty-iconSize: 18px 18px;
-- }
-- QDialog#AskNexerpEntry QToolButton#btnMic:hover { background: {{primary.soft}}; border-color: {{primary.soft.border}}; }
-- QDialog#AskNexerpEntry QToolButton#btnMic:disabled { background: {{surface}}; }
-- QDialog#AskNexerpEntry QPushButton#btnAsk { min-width: 104px; padding: 7px 16px; }
--
-- /* Asking (panel A): a thin brand bar, the words under it */
-- QDialog#AskNexerpEntry QProgressBar#pbBusy {
--     background: {{surface.alt}};
--     border: none;
--     border-radius: 2px;
--     max-height: 5px;
--     min-height: 5px;
-- }
-- QDialog#AskNexerpEntry QProgressBar#pbBusy::chunk { background: {{primary}}; border-radius: 2px; }
--
-- /* A status reason under the box (panels D, E, F): the line in text colour, the "Do:" line in green */
-- QDialog#AskNexerpEntry QLabel#lblReasonLine { color: {{text}}; }
-- QDialog#AskNexerpEntry QLabel#lblReasonTodo { color: {{success}}; font-weight: 600; }
--
-- /* "Try:" chips (from /ai-report/status tryQuestions) */
-- QDialog#AskNexerpEntry QPushButton[nexRole="tryChip"] {
--     background: {{surface}};
--     color: {{text}};
--     border: 1px solid {{border}};
--     border-radius: 12px;
--     padding: 3px 11px;
--     font-size: 11px;
-- }
-- QDialog#AskNexerpEntry QPushButton[nexRole="tryChip"]:hover { background: {{primary.softer}}; border-color: {{primary.soft.border}}; color: {{primary}}; }
-- QDialog#AskNexerpEntry QPushButton[nexRole="tryChip"]:disabled { color: {{text.muted}}; background: {{surface.alt}}; }
--
-- /* ── the answer card ──────────────────────────────────────────────────── */
-- QDialog#AskNexerpEntry QFrame#frmAnswer {
--     background: {{surface}};
--     border: 1px solid {{border}};
--     border-radius: 8px;
-- }
-- QDialog#AskNexerpEntry QLabel#lblAnsTitle { font-size: 16px; font-weight: 700; color: {{text}}; }
-- QDialog#AskNexerpEntry QLabel#capCounts { color: {{text}}; }
-- QDialog#AskNexerpEntry QLabel#lblEmpty { color: {{text.muted}}; font-size: 13px; }
-- QDialog#AskNexerpEntry QLabel#lblChartCap { color: {{text}}; font-size: 11px; }
-- QDialog#AskNexerpEntry QLabel#lblTruncated { padding: 2px 0px; }
-- /* CANNOT_ANSWER / NEED_DETAIL (panel B): the reply box, a little roomier than a badge head */
-- QDialog#AskNexerpEntry QLabel#lblReply { padding: 10px 12px; font-weight: 500; }
--
-- /* The chart beside the grid: the top 3 bars in the brand colour, the rest the same at a lighter shade (drawn) */
-- QDialog#AskNexerpEntry NexMiniChart#chart {
--     background: transparent;
--     qproperty-accentColor: {{primary}};
--     qproperty-mutedColor: {{border}};
--     qproperty-textColor: {{text.muted}};
-- }
--
-- /* "How this was worked out — show the query" and "What the AI can see": link-look flat buttons */
-- QDialog#AskNexerpEntry QPushButton#btnShowQuery,
-- QDialog#AskNexerpEntry QPushButton#btnWhatAi {
--     background: transparent;
--     border: none;
--     color: {{primary}};
--     font-weight: 600;
--     padding: 2px 0px;
--     text-align: left;
-- }
-- QDialog#AskNexerpEntry QPushButton#btnWhatAi { text-decoration: underline; }
-- QDialog#AskNexerpEntry QPushButton#btnShowQuery:hover,
-- QDialog#AskNexerpEntry QPushButton#btnWhatAi:hover { color: {{primary.hover}}; }
-- QDialog#AskNexerpEntry QPushButton#btnShowQuery:disabled,
-- QDialog#AskNexerpEntry QPushButton#btnWhatAi:disabled { color: {{text.muted}}; }
--
-- /* The query (panel G): read-only, monospace, the page grey */
-- QDialog#AskNexerpEntry QPlainTextEdit#txtQuery {
--     background: {{surface.alt}};
--     color: {{text}};
--     border: 1px solid {{border}};
--     border-radius: 4px;
--     font-family: 'DejaVu Sans Mono', monospace;
--     font-size: 11px;
-- }
-- QDialog#AskNexerpEntry QLineEdit#txtFollow { padding: 6px 8px; }
-- QDialog#AskNexerpEntry QPushButton#btnFollow { min-width: 96px; }
-- QDialog#AskNexerpEntry QLabel#lblPrivacy { font-size: 11px; }
--
-- /* ── Save as report / Rename (panel H) ────────────────────────────────── */
-- QDialog#AskSaveDialog { background: {{surface}}; }
-- QDialog#AskSaveDialog QLineEdit#txtName { padding: 6px 8px; border: 1px solid {{border}}; border-radius: 4px; }
-- QDialog#AskSaveDialog QLineEdit#txtName:focus { border-color: {{primary}}; }
-- QDialog#AskSaveDialog QFrame#frmTaken {
--     background: {{warning.bg}};
--     border: 1px solid {{warning}};
--     border-radius: 6px;
-- }
-- QDialog#AskSaveDialog QFrame#frmTaken QLabel#lblTaken { background: transparent; padding: 4px 6px; }
-- QDialog#AskSaveDialog QPushButton#btnSameName {
--     background: {{surface}};
--     color: {{primary}};
--     border: 1px solid {{primary}};
--     border-radius: 4px;
--     padding: 5px 12px;
-- }
--
-- /* ── What the AI can see ──────────────────────────────────────────────── */
-- QDialog#AskCatalogueDialog { background: {{surface}}; }
-- QDialog#AskCatalogueDialog QTreeWidget#treeViews { border: 1px solid {{border}}; border-radius: 4px; }
-- QDialog#AskCatalogueDialog QTreeWidget#treeViews::item { padding: 3px 2px; }
--
-- /* ═══ v75 shell block (qt-screen, 2026-12-14), the owner's UI list of 14-12. Code that goes with it (NexERP main):
--        the header shows the logo only (lblAppName / lblSubTitle gone: their two Part B rules are cut in place); a
--        module's menu drops from the bar's bottom edge, under its Alt+N line (MenuWindow::placeModuleMenu); the
--        workspace picture, changeable per user on this PC (user menu → Background picture…, NexMdiArea draws it
--        "cover"); MenuWindow carries the theme's base as [nexBase="LIGHT" | "DARK"] (ThemeManager::themeBase).
--    - workspaceColor: the workspace's colour when the user picks Plain.
--    - [nexBase="DARK"] (MAROON DARK): the top bar and the status bar take the theme's menu.bg / menu.fg (the catalogue's
--      "shell module buttons / menu bar" keys, unused by the template before v75), the bar a gradient to primary. A
--      LIGHT theme (MAROON / YELLOW / BLUE) matches none of these rules, so it looks as before. The hover / open
--      column on the dark bar is a white veil (a lighten, not a brand colour: it works on any dark menu.bg). ═══ */
--
-- /* The workspace behind the screens, when Plain is picked */
-- MenuWindow { qproperty-workspaceColor: {{surface.alt}}; }
--
-- /* DARK base: the top bar */
-- MenuWindow[nexBase="DARK"] { qproperty-menuIconTint: {{menu.fg}}; }
-- MenuWindow[nexBase="DARK"] QToolBar { background-color: qlineargradient(x1: 0, y1: 0, x2: 1, y2: 0, stop: 0 {{menu.bg}}, stop: 1 {{primary}}); border: none; border-bottom: 1px solid {{menu.bg}}; }
-- MenuWindow[nexBase="DARK"] QLabel#lblLogoBox { background-color: {{menu.fg}}; color: {{menu.bg}}; }
-- MenuWindow[nexBase="DARK"] QFrame#moduleKeyBox:hover { background-color: rgba(255, 255, 255, 26); }
-- MenuWindow[nexBase="DARK"] QFrame#moduleKeyBox[nexTone="open"] { background-color: rgba(255, 255, 255, 51); }
-- MenuWindow[nexBase="DARK"] QFrame#moduleKeyBox QToolButton[class="menuButton"],
-- MenuWindow[nexBase="DARK"] QFrame#moduleKeyBox QToolButton[class="menuButton"]:hover,
-- MenuWindow[nexBase="DARK"] QFrame#moduleKeyBox QToolButton[class="menuButton"]:pressed { color: {{menu.fg}}; }
-- MenuWindow[nexBase="DARK"] QLabel#moduleKeyHint { color: {{primary.soft.border}}; }
--
-- /* DARK base: the status bar */
-- MenuWindow[nexBase="DARK"] QFrame#footerFrame { background: {{menu.bg}}; border-top: 1px solid {{menu.bg}}; }
-- MenuWindow[nexBase="DARK"] QLabel[class="footerText"] { color: {{primary.soft.border}}; }
-- MenuWindow[nexBase="DARK"] QLabel[class="footerValue"],
-- MenuWindow[nexBase="DARK"] QLabel#footerStatus { color: {{menu.fg}}; }
-- MenuWindow[nexBase="DARK"] QLabel[class="footerSeparator"] { color: {{text.muted}}; }
--
-- /* ═══ Price List (menu 317, Reports) — mockup v3 A / T / M / W + v1 C (share/inventory/price-list/price_list_mockup_v3.png) ═══
--    NOT PUBLISHED (draft, 2026-12-14, qt-screen). For the next template (v76, on top of the staged v75): paste it at the END.
--    Layout: NexERP src/modules/inventory/report/pricelist/price_list_entry.ui (+ _more, _templates, _template_save, _whatsapp).
--    House rule (theme plan 02-12, v73+): this form's own extras block — every selector starts with its form root:
--      QDialog#PriceListEntry         the screen (title + pills, tabs, the strip + chips, seven tiles, PRODUCTS + Find,
--                                     the band row, the grid, the selected product's pane, the Sent tab, the footer)
--      QDialog#PriceListMore          More filters · F8
--      QDialog#PriceListTemplates     the Template field, open (T1)
--      QDialog#PriceListTemplateSave  Save template · Ctrl+Shift+S (T2)
--      QDialog#PriceListWhatsApp      Send on WhatsApp · Ctrl+W (W + C1)
--    PriceListGrid is an ItemLedgerGrid: the v63 "ItemLedgerGrid" rules (rows, the focused row, the header, the tones)
--    reach it; below only this report's own qproperties (pills, group rows, shortage shade, corner marks, band row).
--    TOKENS ONLY (no colour literal anywhere, comments included). No violet token: the mockup's violet (scheme ★, SCHEMES
--    tile, PRICE CHANGES AHEAD, the "ahead" corner) is drawn in the info family; its teal (QTY, CHANGED tile, greeting
--    chip) in the success family; its orange (Cost / Min) in the warning family.
--    15-12 (owner, for 1366 x 768): the tiles are ONE slim line each (plTileCap + plTileVal, the sub-line is the tooltip);
--    the selected product's pane folds to a head bar (plPaneBar: plPaneFold ▾ / ▸, plPaneHead, plKey "F9"); the count
--    line and the grid's heading are thinner. Roles + tones only: no #objectName rule was added. */
--
-- /* 1. the page + the title band: "Price List", the "as of" and FY pills */
-- QDialog#PriceListEntry { background-color: {{surface}}; }
-- QDialog#PriceListEntry QFrame#plTitleBar,
-- QDialog#PriceListEntry QFrame#plFoot { background: transparent; border: none; }
-- QDialog#PriceListEntry QFrame#plFoot { border-top: 1px solid {{border}}; }
-- QDialog#PriceListEntry QLabel[nexRole="plTitle"] { color: {{text}}; font-size: 19px; font-weight: 800; }
-- QDialog#PriceListEntry QLabel[nexRole="plPill"] { background: {{surface.alt}}; color: {{text.muted}}; font-size: 11px;
--     border-radius: 9px; padding: 2px 10px; }
-- QDialog#PriceListEntry QLabel[nexRole="plPill"][nexTone="info"] { background: {{info.bg}}; color: {{info}}; font-weight: 600; }
-- QDialog#PriceListEntry QLabel[nexRole="plPill"][nexTone="warning"] { background: {{warning.bg}}; color: {{warning}};
--     font-weight: 700; font-size: 10px; }
--
-- /* 2. the tabs: muted words with their Ctrl+n key, the current one in the brand with a 2px underline */
-- QDialog#PriceListEntry QFrame#plTabStrip { background: transparent; border: none; border-bottom: 1px solid {{border}}; }
-- QDialog#PriceListEntry QTabBar#plTabs { background: transparent; }
-- QDialog#PriceListEntry QTabBar#plTabs::tab { background: transparent; color: {{text.muted}}; border: none;
--     border-bottom: 2px solid transparent; padding: 5px 12px 6px 12px; margin-right: 6px; font-size: 13px; font-weight: 600; }
-- QDialog#PriceListEntry QTabBar#plTabs::tab:hover { color: {{text}}; }
-- QDialog#PriceListEntry QTabBar#plTabs::tab:selected { color: {{primary}}; border-bottom: 2px solid {{primary}}; }
-- QDialog#PriceListEntry QLabel#plTabKey { color: {{text.muted}}; font-size: 10px; font-weight: normal; background: transparent; }
--
-- /* 3. the strip: one grey card; captions left of their fields; Units / Paper as segmented buttons; the Template field */
-- QDialog#PriceListEntry QFrame#plStrip,
-- QDialog#PriceListEntry QFrame#sentStrip { background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#PriceListEntry QFrame#plStrip QLabel,
-- QDialog#PriceListEntry QFrame#sentStrip QLabel { background: transparent; }
-- QDialog#PriceListEntry QLabel[nexRole="plFieldLabel"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#PriceListEntry QPushButton[nexRole="plSeg"] { background: {{surface}}; color: {{text}}; border: 1px solid {{border}};
--     border-radius: 0px; padding: 4px 12px; font-size: 12px; font-weight: 600; min-height: 0px; margin: 0px; }
-- QDialog#PriceListEntry QPushButton[nexRole="plSeg"][plEdge="first"] { border-top-left-radius: 4px; border-bottom-left-radius: 4px; }
-- QDialog#PriceListEntry QPushButton[nexRole="plSeg"][plEdge="last"] { border-top-right-radius: 4px; border-bottom-right-radius: 4px; }
-- QDialog#PriceListEntry QPushButton[nexRole="plSeg"]:hover { background: {{primary.softer}}; }
-- QDialog#PriceListEntry QPushButton[nexRole="plSeg"]:checked { background: {{primary}}; color: {{on.primary}}; border-color: {{primary}}; }
-- QDialog#PriceListEntry QPushButton[nexRole="plTemplateField"] { background: {{surface}}; color: {{text}}; text-align: left;
--     border: 1px solid {{border}}; border-radius: 3px; padding: 3px 8px; font-size: 12px; font-weight: normal; min-height: 0px; }
-- QDialog#PriceListEntry QPushButton[nexRole="plTemplateField"]:hover { border-color: {{primary.soft.border}}; }
-- QDialog#PriceListEntry QPushButton[nexRole="plTemplateField"]:focus { border-color: {{focus}}; }
-- /* Show while the list on screen is older than the choices (no hint line, Q44): a ring, F5 refreshes */
-- QDialog#PriceListEntry QPushButton#btnShow[plStale="true"] { border: 2px solid {{warning}}; }
--
-- /* 4. the chips of what is set (row 3): caption muted, value bold, × right; Customer in info, Greeting in success (teal) */
-- QDialog#PriceListEntry QFrame[nexRole="plChip"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 11px; }
-- QDialog#PriceListEntry QFrame[nexRole="plChip"][nexTone="info"] { background: {{info.bg}}; border-color: {{info.bg}}; }
-- QDialog#PriceListEntry QFrame[nexRole="plChip"][nexTone="teal"] { background: {{success.bg}}; border-color: {{success.bg}}; }   /* the mockup's teal */
-- QDialog#PriceListEntry QFrame[nexRole="plChip"] QLabel { background: transparent; }
-- QDialog#PriceListEntry QLabel[nexRole="plChipCap"] { color: {{text.muted}}; font-size: 11px; }
-- QDialog#PriceListEntry QLabel[nexRole="plChipVal"] { color: {{text}}; font-size: 11px; font-weight: 600; }
-- QDialog#PriceListEntry QFrame[nexRole="plChip"][nexTone="info"] QLabel[nexRole="plChipVal"] { color: {{info}}; }
-- QDialog#PriceListEntry QFrame[nexRole="plChip"][nexTone="teal"] QLabel[nexRole="plChipVal"] { color: {{success}}; }
-- QDialog#PriceListEntry QToolButton[nexRole="plChipClear"] { background: transparent; border: none; color: {{text.muted}};
--     font-size: 12px; padding: 0px 4px; }
-- QDialog#PriceListEntry QToolButton[nexRole="plChipClear"]:hover { color: {{danger}}; }
--
-- /* 5. the seven tiles, ONE slim line each (owner 15-12): a coloured left edge, "CAPTION figure" (the sub-line is the
--       tooltip); a click filters the run; the one in use reads in the brand's soft shade, its left edge kept */
-- QDialog#PriceListEntry QFrame[nexRole="plTile"] { background: {{surface}}; border: 1px solid {{border}};
--     border-left: 3px solid {{text.muted}}; border-radius: 4px; }
-- QDialog#PriceListEntry QFrame[nexRole="plTile"][nexTone="primary"] { border-left-color: {{primary}}; }
-- QDialog#PriceListEntry QFrame[nexRole="plTile"][nexTone="info"] { border-left-color: {{info}}; }        /* SCHEMES / AHEAD: the mockup's violet */
-- QDialog#PriceListEntry QFrame[nexRole="plTile"][nexTone="warning"] { border-left-color: {{warning}}; }
-- QDialog#PriceListEntry QFrame[nexRole="plTile"][nexTone="danger"] { border-left-color: {{danger}}; }
-- QDialog#PriceListEntry QFrame[nexRole="plTile"][nexTone="success"] { border-left-color: {{success}}; }  /* the mockup's teal */
-- QDialog#PriceListEntry QFrame[nexRole="plTile"]:hover { background: {{surface.alt}}; }
-- QDialog#PriceListEntry QFrame[nexRole="plTile"][plActive="true"] { background: {{primary.softer}};
--     border-top-color: {{primary.soft.border}}; border-right-color: {{primary.soft.border}}; border-bottom-color: {{primary.soft.border}}; }
-- QDialog#PriceListEntry QFrame[nexRole="plTile"] QLabel { background: transparent; border: none; }
-- QDialog#PriceListEntry QLabel[nexRole="plTileCap"] { color: {{text.muted}}; font-size: 10px; font-weight: 700; }
-- QDialog#PriceListEntry QLabel[nexRole="plTileVal"] { color: {{text}}; font-size: 14px; font-weight: 800; }
-- QDialog#PriceListEntry QLabel[nexRole="plTileVal"][nexTone="primary"] { color: {{primary}}; }   /* PRICE-LIST PRODUCTS */
-- QDialog#PriceListEntry QLabel[nexRole="plTileVal"][nexTone="warning"] { color: {{warning}}; }   /* NO PRICE */
-- QDialog#PriceListEntry QLabel[nexRole="plTileVal"][nexTone="danger"] { color: {{danger}}; }     /* SHORT AFTER ORDERS */
-- QDialog#PriceListEntry QLabel[nexRole="plTileVal"][nexTone="info"] { color: {{info}}; }         /* SCHEMES ★ */
--
-- /* 6. PRODUCTS + Find; the grid's white box; the count under the rows; the splitter to the pane */
-- QDialog#PriceListEntry QFrame[nexRole="plSectionHead"] { background: transparent; border: none; }
-- QDialog#PriceListEntry QLabel[nexRole="plSectionTitle"] { color: {{primary}}; font-size: 11px; font-weight: 800; background: transparent; }
-- QDialog#PriceListEntry QLineEdit#plFind { border: 1px solid {{border}}; border-radius: 3px; padding: 2px 6px;
--     background: {{surface}}; color: {{text}}; font-size: 12px; }
-- QDialog#PriceListEntry QFrame[nexRole="plGridCard"] { background: {{surface}}; border: 1px solid {{border}}; border-radius: 3px; }
-- QDialog#PriceListEntry QLabel[nexRole="plCount"] { color: {{info}}; font-size: 11px; padding: 2px 8px;
--     background: {{surface.alt}}; border-top: 1px solid {{border}}; }
-- QDialog#PriceListEntry QSplitter#plSplit::handle:vertical { background: transparent; margin: 3px 0px; }
-- QDialog#PriceListEntry QSplitter#plSplit::handle:vertical:hover { background: {{primary.soft.border}}; }
--
-- /* 7. the band row over the header (MRP · WHOLE SALE · RETAIL · <CUSTOMER> · STOCK NOW · STAFF · COST · MIN PRICE) */
-- QDialog#PriceListEntry PriceListBands {
--     background: transparent;
--     qproperty-bandBg: {{surface.alt}};
--     qproperty-bandFg: {{text}};
--     qproperty-custBg: {{info.bg}};
--     qproperty-custFg: {{info}};
--     qproperty-staffBg: {{danger.bg}};          /* the mockup's pink */
--     qproperty-staffFg: {{danger}};
--     qproperty-costBg: {{warning.bg}};
--     qproperty-costFg: {{warning}};             /* the mockup's orange */
--     qproperty-bandBorder: {{border}};
--     qproperty-bandHeight: 18;
--     qproperty-bandFontPx: 10;
--     qproperty-bandWeight: 700;
-- }
--
-- /* 8. the grids (PriceListGrid = ItemLedgerGrid + this report's roles): pills by tone, group rows, shortage shade,
--       corner marks (up danger / down success / ahead info), the product's name weight */
-- QDialog#PriceListEntry PriceListGrid,
-- QDialog#PriceListTemplates PriceListGrid,
-- QDialog#PriceListWhatsApp PriceListGrid {
--     qproperty-pillAmberBg: {{warning.bg}};      /* NO WS PRICE / NO PRICE / NO NUMBER */
--     qproperty-pillAmberFg: {{warning}};
--     qproperty-pillTealBg: {{success.bg}};       /* QTY: the mockup's teal */
--     qproperty-pillTealFg: {{success}};
--     qproperty-pillInfoBg: {{info.bg}};          /* OWN */
--     qproperty-pillInfoFg: {{info}};
--     qproperty-pillStarBg: transparent;          /* ★n: mockup violet text, no box */
--     qproperty-pillStarFg: {{info}};
--     qproperty-pillMutedBg: {{surface.alt}};     /* WAITING / STOPPED / SKIPPED */
--     qproperty-pillMutedFg: {{text.muted}};
--     qproperty-pillDangerBg: {{danger.bg}};      /* NEXT / NO PDF */
--     qproperty-pillDangerFg: {{danger}};
--     qproperty-pillCreditBg: {{success.bg}};     /* CHAT OPENED / OPENS WITH */
--     qproperty-pillCreditFg: {{success}};
--     qproperty-groupRowBg: {{primary.softer}};   /* the mockup's group band */
--     qproperty-groupRowFg: {{primary}};
--     qproperty-groupCountFg: {{text.muted}};
--     qproperty-negativeBg: {{danger.bg}};
--     qproperty-markUp: {{danger}};
--     qproperty-markDown: {{success}};
--     qproperty-markAhead: {{info}};              /* mockup violet */
--     qproperty-markSize: 7;
--     qproperty-nameWeight: 600;
-- }
-- /* the PRODUCTS grid's heading: a thinner one under the band row (15-12, 1366 x 768) */
-- QDialog#PriceListEntry PriceListGrid#plGrid QHeaderView::section:horizontal { font-size: 11px; padding: 4px 7px; }
--
-- /* 9. the selected product's pane: a grey card, four columns; the stock box pink (staff only), the paper lines boxed */
-- QDialog#PriceListEntry QFrame[nexRole="plPane"] { background: {{surface.alt}}; border: 1px solid {{border}}; border-radius: 6px; }
-- QDialog#PriceListEntry QFrame[nexRole="plPane"] QLabel { background: transparent; }
-- QDialog#PriceListEntry QLabel[nexRole="plPaneHead"] { color: {{primary}}; font-size: 11px; font-weight: 800; }
-- /* its head bar folds it (15-12): ▾ open / ▸ folded, a click or F9; folded, the pane is this bar only */
-- QDialog#PriceListEntry QFrame[nexRole="plPaneBar"] { background: transparent; border: none; }
-- QDialog#PriceListEntry QToolButton[nexRole="plPaneFold"] { background: transparent; border: none; color: {{primary}};
--     font-size: 12px; font-weight: 800; padding: 0px 2px; }
-- QDialog#PriceListEntry QToolButton[nexRole="plPaneFold"]:hover { color: {{primary.hover}}; }
-- QDialog#PriceListEntry QFrame[nexRole="plPaneBar"]:hover { background: {{primary.softer}}; border-radius: 3px; }   /* the bar is the click target */
-- QDialog#PriceListEntry QLabel[nexRole="plKey"] { color: {{text.muted}}; font-size: 10px; background: transparent; }
-- QDialog#PriceListEntry QLabel[nexRole="plPaneCap"] { color: {{text.muted}}; font-size: 10px; font-weight: 700; }
-- QDialog#PriceListEntry QFrame[nexRole="plStockBox"] { background: {{danger.bg}}; border: 1px solid {{danger.bg}}; border-radius: 4px; }
-- QDialog#PriceListEntry QFrame[nexRole="plStockBox"] QLabel[nexRole="plPaneCap"] { color: {{danger}}; }
-- /* the template list and the recipients read as lists (mockups T1, C1): their empty part is the card, not the house grey */
-- QDialog#PriceListTemplates PriceListGrid,
-- QDialog#PriceListWhatsApp PriceListGrid { qproperty-emptyAreaColor: {{surface}}; }
-- QDialog#PriceListEntry QFrame[nexRole="plPane"] PriceListGrid { background-color: transparent; qproperty-rowLine: transparent;
--     qproperty-rowHeight: 20; qproperty-emptyAreaColor: transparent; }
-- QDialog#PriceListEntry QFrame[nexRole="plPane"] PriceListGrid QHeaderView { background-color: transparent; }
-- QDialog#PriceListEntry QFrame[nexRole="plPane"] PriceListGrid QHeaderView::section:horizontal { background-color: transparent;
--     color: {{text.muted}}; font-weight: 600; border: none; }
-- QDialog#PriceListEntry QLabel[nexRole="plPaperCap"] { color: {{text.muted}}; font-size: 11px; font-weight: 600; }
-- QDialog#PriceListEntry QLabel[nexRole="plPaperLine"] { background: {{surface}}; color: {{text}}; border: 1px solid {{border}};
--     border-radius: 3px; padding: 4px 8px; font-size: 10px; }
--
-- /* 10. the footer: WhatsApp outlined in success (the mockup's green), Print primary (global role) */
-- QDialog#PriceListEntry QPushButton[nexRole="plWhatsApp"] { background: {{surface}}; color: {{success}};
--     border: 1px solid {{success}}; border-radius: 4px; padding: 4px 14px; font-weight: 600; }
-- QDialog#PriceListEntry QPushButton[nexRole="plWhatsApp"]:hover { background: {{success.bg}}; }
-- /* disabled: its own rule outranks the house QPushButton:disabled, so the muted text is set here (tokens only) */
-- QDialog#PriceListEntry QPushButton[nexRole="plWhatsApp"]:disabled { background: {{surface.alt}}; color: {{text.muted}}; border-color: {{border}}; }
--
-- /* 11. More filters · F8: caption | field (no hint lines, Q44); ON THE PAPER section; Reset left, Cancel / Apply right */
-- QDialog#PriceListMore { background-color: {{surface}}; font-size: 13px; }
-- QDialog#PriceListMore QFrame#moreHeadRow { background: transparent; border: none; border-bottom: 1px solid {{border}}; }
-- QDialog#PriceListMore QLabel#moreHead { color: {{primary}}; font-size: 14px; font-weight: 800; }
-- QDialog#PriceListMore QLabel#moreWhat { color: {{text.muted}}; font-size: 11px; }
-- QDialog#PriceListMore QLabel[nexRole="moreCap"] { color: {{text}}; font-size: 12px; }
-- QDialog#PriceListMore QLabel[nexRole="moreSection"] { color: {{text.muted}}; font-size: 10px; font-weight: 800;
--     border-top: 1px solid {{border}}; padding-top: 8px; }
-- QDialog#PriceListMore QFrame#moreFoot { background: transparent; border: none; border-top: 1px solid {{border}}; }
--
-- /* 12. the Template field, open (T1): a dropdown-like card; the template's grid */
-- QDialog#PriceListTemplates { background-color: {{surface}}; }
-- QDialog#PriceListTemplates QFrame#tplCard { background: {{surface}}; border: 1px solid {{border}}; border-radius: 4px; }
--
-- /* 13. Save template (T2): Name *, the tick, what it keeps as chips */
-- QDialog#PriceListTemplateSave { background-color: {{surface}}; font-size: 13px; }
-- QDialog#PriceListTemplateSave QFrame#saveHeadRow { background: transparent; border: none; }
-- QDialog#PriceListTemplateSave QLabel#saveHead { color: {{primary}}; font-size: 15px; font-weight: 800; }
-- QDialog#PriceListTemplateSave QLabel[nexRole="moreCap"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#PriceListTemplateSave QLabel[nexRole="plKeep"] { background: {{surface.alt}}; color: {{text}}; border-radius: 9px;
--     padding: 2px 9px; font-size: 11px; }
-- QDialog#PriceListTemplateSave QFrame#saveFoot { background: transparent; border: none; border-top: 1px solid {{border}}; }
--
-- /* 14. Send on WhatsApp (W + C1): the head in success (the mockup's green), the way pill, recipients, the language chips,
--        the text box, the PDF chip, Open next chat primary */
-- QDialog#PriceListWhatsApp { background-color: {{surface}}; font-size: 13px; }
-- QDialog#PriceListWhatsApp QFrame#waHeadRow { background: transparent; border: none; border-bottom: 1px solid {{border}}; }
-- QDialog#PriceListWhatsApp QLabel#waHead { color: {{success}}; font-size: 15px; font-weight: 800; }
-- QDialog#PriceListWhatsApp QLabel#waWhat { color: {{text.muted}}; font-size: 11px; }
-- QDialog#PriceListWhatsApp QLabel[nexRole="plPill"] { border-radius: 9px; padding: 2px 10px; font-size: 10px; font-weight: 700; }
-- QDialog#PriceListWhatsApp QLabel[nexRole="plPill"][nexTone="success"] { background: {{success.bg}}; color: {{success}}; }
-- QDialog#PriceListWhatsApp QLabel[nexRole="plPill"][nexTone="warning"] { background: {{warning.bg}}; color: {{warning}}; }
-- QDialog#PriceListWhatsApp QLabel[nexRole="plPill"][nexTone="danger"] { background: {{danger.bg}}; color: {{danger}}; }
-- QDialog#PriceListWhatsApp QLabel[nexRole="moreCap"] { color: {{text.muted}}; font-size: 12px; }
-- QDialog#PriceListWhatsApp QLabel[nexRole="moreSection"] { color: {{text.muted}}; font-size: 10px; font-weight: 800; }
-- QDialog#PriceListWhatsApp QFrame#waCard { background: {{surface}}; border: 1px solid {{border}}; border-radius: 3px; }
-- QDialog#PriceListWhatsApp QPushButton[nexRole="plLang"] { background: {{surface.alt}}; color: {{text.muted}}; border: none;
--     border-radius: 9px; padding: 1px 9px; font-size: 10px; font-weight: 700; min-height: 0px; }
-- QDialog#PriceListWhatsApp QPushButton[nexRole="plLang"]:checked { background: {{primary.softer}}; color: {{primary}}; }
-- QDialog#PriceListWhatsApp QPlainTextEdit#txtChat { border: 1px solid {{border}}; border-radius: 4px; padding: 4px;
--     background: {{surface}}; color: {{text}}; font-size: 12px; }
-- QDialog#PriceListWhatsApp QPlainTextEdit#txtChat:focus { border-color: {{focus}}; }
-- QDialog#PriceListWhatsApp QLabel#waPdfName { color: {{text}}; font-size: 12px; }
-- QDialog#PriceListWhatsApp QLabel#waProgress { color: {{text.muted}}; font-size: 11px; }
-- QDialog#PriceListWhatsApp QFrame#waFoot { background: transparent; border: none; border-top: 1px solid {{border}}; }
-- QDialog#PriceListWhatsApp QPushButton#btnOpenChat { background: {{success}}; color: {{on.primary}}; border: 1px solid {{success}}; }
-- QDialog#PriceListWhatsApp QPushButton#btnOpenChat:disabled { background: {{surface.alt}}; color: {{text.muted}}; border-color: {{border}}; }
--
-- /* ═══ v81: the Sales Bill v7 block - share/sales/sales-bill-rework-2026-12-18/qt-v7/sale_bill_v7_theme_block.qss
--    (md5 ffb21bc7a3bfb765cecad58f264796b5), verbatim. It replaces the old SaleBillEntry section (the note at the old place says so)
--    and sits right before Part R, where the draft pictures' text had it in every FormSheets sheet
--    (it was appended after Part R there; Part R is in no form sheet, so the sheets are the same). ═══ */
-- /* ── Sales Bill v7 (sales_bill_rework_v7_header_points.png) — DRAFT for the next template version ─────────────
--    Tokens only. It REPLACES the R1 draft (qt-r1/sale_bill_r1_theme_block.qss): the rail is gone, the band's three
--    cards, the ticks row and the 4 x 5 header are new.
--    The same version REMOVES the old #SaleBillEntry rules (v80 lines 478-516), as the R1 draft said; the one kept
--    from them (lblGstBadges) is restated below. Kept elsewhere in v80: lblReturnChip (v80 line 2144).
--    Every rule here is keyed QDialog#SaleBillEntry, so FormSheets moves it onto the form's own sheet: nothing is
--    added to the app-wide sheet.
--    The screen also uses the shared roles (v77+): formTitle, statusPill (+ nexTone), hintText, iconTool, tag,
--    outline, primary, footerBar, surfaceCard (the three cards) and rule (the bill amount card's divider). */
--
-- /* the form */
-- /* v84: the Sales Bill clean look (white page, captions not bold, as Sales Return) */
-- QDialog#SaleBillEntry{background-color:{{surface}}}
-- QDialog#SaleBillEntry QLabel#lblGstBadges{font-size:11px;padding:0 6px}
--
-- /* 1 · the title row: "Sales Bill — new", company · counter, the state pill at the right */
-- QDialog#SaleBillEntry QLabel#lblContext{color:{{text.muted}};font-size:12px}
-- QDialog#SaleBillEntry QLabel#lblSourceList{color:{{text.muted}};font-size:11px}
--
-- /* the quick row (iconTool buttons) */
-- QDialog#SaleBillEntry QFrame#frameQuick QToolButton[nexRole="iconTool"]{padding:2px}
--
-- /* 2 / 3 · the header: four columns of five rows, 24 px fields */
-- /* v84: the Sales Bill clean look (white page, captions not bold, as Sales Return) */
-- QDialog#SaleBillEntry QFrame#frameHead QLabel{color:{{text.muted}};font-size:12px;font-weight:normal}
-- QDialog#SaleBillEntry QFrame#frameHead QLineEdit,QDialog#SaleBillEntry QFrame#frameTicks QLineEdit{padding:2px 7px}
-- QDialog#SaleBillEntry QFrame#frameHead QComboBox{padding:2px 28px 2px 8px}
-- QDialog#SaleBillEntry QFrame#frameHead QLineEdit:disabled{background-color:{{surface.alt}};color:{{text}}}
-- QDialog#SaleBillEntry QFrame#frameHead QLineEdit#txtBillRefno{background-color:{{surface.alt}};color:{{text.muted}}}
--
-- /* 4 · the ticks row: the five ticks, the Shipping chip, Remarks */
-- QDialog#SaleBillEntry QFrame#frameTicks QCheckBox{color:{{text}}}
-- /* v84: the Sales Bill clean look (white page, captions not bold, as Sales Return) */
-- QDialog#SaleBillEntry QFrame#frameTicks QLabel#lblRemarks{color:{{text.muted}};font-size:12px;font-weight:normal}
-- QDialog#SaleBillEntry QFrame#frameShipChip{background-color:{{primary.soft}};border:1px solid {{primary.soft.border}};border-radius:11px}
-- QDialog#SaleBillEntry QFrame#frameShipChip QLabel#lblTransport{color:{{primary}};font-size:11px;font-weight:700}
-- QDialog#SaleBillEntry QToolButton[nexRole="shipChip"]{background:transparent;border:1px solid transparent;border-radius:9px;color:{{text}};font-size:12px;font-weight:600;padding:1px 4px}
-- QDialog#SaleBillEntry QToolButton[nexRole="shipChip"]:focus{border:1px solid {{focus}}}
--
-- /* 5 · the LINE strip under the grid */
-- QDialog#SaleBillEntry QLabel#lblLineTag{background-color:{{primary}};color:{{on.primary}};border-radius:9px;font-size:11px;font-weight:700;padding:1px 8px}
-- QDialog#SaleBillEntry QLabel#lblStockInfo{color:{{text}};font-size:12px}
--
-- /* 6 / 7 / 8 · the band: charges · the customer's account · the bill amount (surfaceCard cards, no titles) */
-- QDialog#SaleBillEntry QFrame#boxCharges NexTable#tblCharges{border:none;background-color:{{surface}}}
-- QDialog#SaleBillEntry QFrame#frameBand QLabel[nexRole="bandLabel"]{color:{{text.muted}};font-size:12px}
-- QDialog#SaleBillEntry QFrame#frameBand QLineEdit[nexRole="bandValue"],QDialog#SaleBillEntry QFrame#frameBand NexDoubleEdit[nexRole="bandValue"]{background:transparent;border:none;color:{{text}};font-size:12px;font-weight:600;padding:0;margin:0}
-- QDialog#SaleBillEntry QFrame#frameBand QLineEdit[nexRole="bandValue"][nexTone="danger"]{color:{{danger}};font-weight:700}
-- QDialog#SaleBillEntry QFrame#frameBand QLineEdit[nexRole="bandValue"][nexTone="warning"]{color:{{warning}};font-weight:700}
-- QDialog#SaleBillEntry QFrame#frameBand QLineEdit[nexRole="bandValue"][nexTone="success"]{color:{{success}};font-weight:700}
-- QDialog#SaleBillEntry QFrame#frameBand QLineEdit[nexRole="bandPill"]{background:transparent;border:none;color:{{text}};font-size:12px;font-weight:600;padding:0}
-- QDialog#SaleBillEntry QFrame#frameBand QLineEdit[nexRole="bandPill"][nexTone="danger"]{background-color:{{danger}};border-radius:8px;color:{{on.primary}};font-size:11px;font-weight:700;padding:0 8px}
-- QDialog#SaleBillEntry QFrame#frameBand QToolButton[nexRole="bandButton"]{background-color:{{surface}};border:1px solid {{border}};border-radius:4px;color:{{text}};font-size:11px;font-weight:700;padding:0 6px}
-- QDialog#SaleBillEntry QFrame#frameBand QToolButton[nexRole="bandButton"]:disabled{color:{{text.muted}}}
-- QDialog#SaleBillEntry QFrame#boxAccount QLabel[nexRole="bandLabel"],QDialog#SaleBillEntry QFrame#boxAccount QLineEdit[nexRole="bandValue"],QDialog#SaleBillEntry QFrame#boxAccount NexDoubleEdit[nexRole="bandValue"]{font-size:11px}
-- QDialog#SaleBillEntry QLabel#lblBillAmountSign{color:{{primary}};font-size:30px;font-weight:800}
-- QDialog#SaleBillEntry NexDoubleEdit#edtTotal,QDialog#SaleBillEntry NexDoubleEdit#edtTotal *{background:transparent;border:none;color:{{primary}};font-size:34px;font-weight:800;padding:0}
-- QDialog#SaleBillEntry QFrame#boxTender NexDoubleEdit[nexRole="bandValue"]{font-size:14px;font-weight:700}
-- QDialog#SaleBillEntry QFrame#boxTotals NexDoubleEdit#edtTaxableAmt{font-weight:800}
--
-- /* 9 · one button row */
-- QDialog#SaleBillEntry QLabel#lblTotalSavings{color:{{text.muted}};font-size:12px}
-- QDialog#SaleBillEntry QFrame#frameBottom QPushButton{font-weight:700}
--
-- /* the Staff popup (a child of the bill: this sheet reaches it) */
-- QDialog#SaleBillEntry QDialog#dlgStaff{background-color:{{surface}}}
--
-- /* ═══ Part R (v77, theme roles step 3, TR-01): the core roles - roles-kit/core-roles-block.qss, made from
--    roles-kit/roles_def.py. 75 rules, 38 role names no widget carries yet (so adding them changes nothing), tokens
--    only. A widget gets one by the nexRole / nexTone property (.ui) or NexStyle::role / tone (code); the batches
--    B1-B9 give the widgets their roles and delete the form rules they replace (roles-kit/build_batch.py). The
--    block stays LAST: a role and a base type rule with a pseudo-state tie on specificity, and the later one wins. ═══ */
-- QDialog[nexRole="page"]{background-color:{{surface}}}
-- QDialog[nexRole="page"][nexTone="alt"]{background-color:{{surface.alt}}}
-- QDialog[nexRole="pageAll"],QDialog[nexRole="pageAll"] QDialog{background-color:{{surface}}}
-- QDialog[nexRole="pageAll"][nexTone="alt"],QDialog[nexRole="pageAll"][nexTone="alt"] QDialog{background-color:{{surface.alt}}}
-- QLabel[nexRole="formTitle"]{color:{{text}};font-size:20px;font-weight:700}
-- QLabel[nexRole="panelTitle"]{color:{{text}};font-size:15px;font-weight:700}
-- QLabel[nexRole="bigFigure"]{color:{{text}};font-size:22px;font-weight:700}
-- /* v86: the figure of a tile in its tone's colour (Meat Day Report; Ledger Statement's Credit and Closing) */
-- QLabel[nexRole="bigFigure"][nexTone="danger"]{color:{{danger}}}
-- QLabel[nexRole="bigFigure"][nexTone="warning"]{color:{{warning}}}
-- QLabel[nexRole="bigFigure"][nexTone="success"]{color:{{success}}}
-- QLabel[nexRole="bigFigure"][nexTone="primary"]{color:{{primary}}}
-- QLabel[nexRole="bodyText"]{color:{{text}}}
-- QLabel[nexRole="bodyText"][nexTone="danger"]{color:{{danger}}}
-- QLabel[nexRole="bodyText"][nexTone="success"]{color:{{success}}}
-- QLabel[nexRole="bodyText"][nexTone="warning"]{color:{{warning}}}
-- QLabel[nexRole="bodyText"][nexTone="info"]{color:{{info}}}
-- QLabel[nexRole="bodyText"][nexTone="primary"]{color:{{primary}}}
-- QLabel[nexRole="smallText"]{color:{{text}};font-size:12px}
-- QLabel[nexRole="strongText"]{color:{{text}};font-weight:700}
-- QLabel[nexRole="strongText"][nexTone="danger"]{color:{{danger}};font-weight:700}
-- QLabel[nexRole="strongText"][nexTone="success"]{color:{{success}};font-weight:700}
-- QLabel[nexRole="strongText"][nexTone="warning"]{color:{{warning}};font-weight:700}
-- QLabel[nexRole="strongText"][nexTone="primary"]{color:{{primary}};font-weight:700}
-- QLabel[nexRole="boldText"]{font-weight:700}
-- QLabel[nexRole="semiText"]{color:{{text}};font-weight:600}
-- QLabel[nexRole="hintText"]{color:{{text.muted}};font-size:11px}
-- QLabel[nexRole="noteText"]{color:{{text.muted}};font-size:12px}
-- QLabel[nexRole="capText"]{color:{{text.muted}};font-size:11px;font-weight:700}
-- QLabel[nexRole="microCap"]{color:{{text.muted}};font-size:10px;font-weight:700}
-- QLabel[nexRole="codeText"]{color:{{text.muted}};font-family:monospace;font-size:10px}
-- QLabel[nexRole="sectionHead"]{color:{{primary}};font-size:12px;font-weight:700}
-- QLabel[nexRole="sectionHead"][nexTone="large"]{color:{{primary}};font-size:13px;font-weight:700}
-- QLabel[nexRole="sectionHead"][nexTone="small"]{color:{{primary}};font-size:11px;font-weight:700}
-- QLabel[nexRole="tag"][nexTone="success"]{background-color:{{success.bg}};color:{{success}}}
-- QLabel[nexRole="tag"][nexTone="warning"]{background-color:{{warning.bg}};color:{{warning}}}
-- QLabel[nexRole="tag"][nexTone="danger"]{background-color:{{danger.bg}};color:{{danger}}}
-- QLabel[nexRole="tag"][nexTone="info"]{background-color:{{info.bg}};color:{{info}}}
-- QLabel[nexRole="tag"][nexTone="primary"]{background-color:{{primary.soft}};color:{{primary}}}
-- QLabel[nexRole="tagSolid"][nexTone="info"]{background-color:{{info}};color:{{on.primary}}}
-- QLabel[nexRole="tagSolid"][nexTone="success"]{background-color:{{success}};color:{{on.primary}}}
-- QLabel[nexRole="tagSolid"][nexTone="danger"]{background-color:{{danger}};color:{{on.primary}}}
-- QLabel[nexRole="tagSolid"][nexTone="primary"]{background-color:{{primary}};color:{{on.primary}}}
-- QLabel[nexRole="statusPill"][nexTone="warning"]{background-color:{{warning.bg}};border-radius:10px;color:{{warning}};font-size:11px;font-weight:700;padding:3px 12px}
-- QLabel[nexRole="statusPill"][nexTone="danger"]{background-color:{{danger.bg}};border-radius:10px;color:{{danger}};font-size:11px;font-weight:700;padding:3px 12px}
-- QLabel[nexRole="statusPill"][nexTone="success"]{background-color:{{success.bg}};border-radius:10px;color:{{success}};font-size:11px;font-weight:700;padding:3px 12px}
-- *[nexRole="clear"]{background-color:transparent;border:none}
-- *[nexRole="clearBg"]{background-color:transparent}
-- QLabel[nexRole="clearText"]{background-color:transparent;color:{{text}}}
-- QLabel[nexRole="clearHint"]{background-color:transparent;color:{{text.muted}};font-size:11px}
-- QWidget[nexRole="surfaceCard"]{background-color:{{surface}};border:1px solid {{border}};border-radius:6px}
-- QWidget[nexRole="surfaceCard"][nexTone="alt"]{background-color:{{surface.alt}};border:1px solid {{border}};border-radius:6px}
-- QWidget[nexRole="surfaceCard"][nexTone="large"]{background-color:{{surface}};border:1px solid {{border}};border-radius:8px}
-- QWidget[nexRole="surfaceCard"][nexTone="small"]{background-color:{{surface}};border:1px solid {{border}};border-radius:4px}
-- QWidget[nexRole="surfaceCard"][nexTone="warning"]{background-color:{{warning.bg}};border:1px solid {{warning}};border-radius:6px}
-- /* For the next seed-template: the shared "how much is used" bar (App Settings > Labels > Next number). */
-- QProgressBar[nexRole="usageBar"]{background-color:{{border}};border:none;border-radius:4px}
-- QProgressBar[nexRole="usageBar"]::chunk{background-color:{{success}};border-radius:4px}
-- QProgressBar[nexRole="usageBar"][nexTone="warning"]::chunk{background-color:{{warning}}}
-- QProgressBar[nexRole="usageBar"][nexTone="danger"]::chunk{background-color:{{danger}}}
-- /* For the next seed-template, beside p2-desktop/theme-lines.qss: the shared card in green and red (Sticker Printing's strip after a print, "no numbers left"). */
-- QWidget[nexRole="surfaceCard"][nexTone="success"]{background-color:{{success.bg}};border:1px solid {{success}};border-radius:6px}
-- QWidget[nexRole="surfaceCard"][nexTone="danger"]{background-color:{{danger.bg}};border:1px solid {{danger}};border-radius:6px}
-- QWidget[nexRole="surfaceBox"]{background-color:{{surface}}}
-- QWidget[nexRole="surfaceFlat"]{background-color:{{surface}};border:none}
-- QWidget[nexRole="footerBar"]{background-color:{{surface}};border-top:1px solid {{border}}}
-- QWidget[nexRole="rule"]{color:{{border}}}
-- QWidget[nexRole="rule"][nexTone="thin"]{color:{{border}};max-height:1px}
-- QWidget[nexRole="ruleBottom"]{background-color:transparent;border:none;border-bottom:1px solid {{border}}}
-- QWidget[nexRole="ruleTop"]{background-color:transparent;border:none;border-top:1px solid {{border}}}
-- QPushButton[nexRole="outline"]{background-color:{{surface}};border:1px solid {{border}};border-radius:6px;color:{{text}};padding:6px 14px}
-- QPushButton[nexRole="solid"]{background-color:{{primary}};border:1px solid {{primary}};border-radius:6px;color:{{on.primary}};font-weight:700;padding:6px 16px}
-- QToolButton[nexRole="iconTool"]{background-color:{{surface}};border:1px solid {{border}};border-radius:6px;padding:2px}
-- QToolButton[nexRole="iconTool"]:hover{background-color:{{surface.alt}}}
-- QToolButton[nexRole="iconTool"]:disabled{background-color:{{surface.alt}};border:1px solid {{surface.alt}}}
-- QLineEdit[nexRole="lockable"]:read-only{background-color:{{surface.alt}};color:{{text.muted}}}
-- QLineEdit[nexRole="lockable"][nexTone="plain"]:read-only{background-color:{{surface}};color:{{text}}}
-- QLineEdit[nexRole="boxed"]{background-color:{{surface.alt}};color:{{text.muted}}}
-- QLineEdit[nexRole="boxBold"]{font-weight:700}
-- QTableWidget[nexRole="plainGrid"]{background-color:{{surface}}}
-- QLabel[nexRole="statusPill"][nexTone="neutral"]{background-color:{{surface.alt}};border-radius:10px;color:{{text.muted}};font-size:11px;font-weight:700;padding:3px 12px}
-- QLabel[nexRole="statusPill"][nexTone="info"]{background-color:{{info.bg}};border-radius:10px;color:{{info}};font-size:11px;font-weight:700;padding:3px 12px}
-- QLabel[nexRole="tag"][nexTone="neutral"]{background-color:{{surface.alt}};color:{{text.muted}}}
-- QWidget[nexRole="kpiTile"]{background-color:{{surface}};border:1px solid {{border}};border-left:4px solid {{text}};border-radius:6px}
-- QWidget[nexRole="kpiTile"][nexTone="warning"]{background-color:{{surface}};border:1px solid {{border}};border-left:4px solid {{warning}};border-radius:6px}
-- QWidget[nexRole="kpiTile"][nexTone="danger"]{background-color:{{surface}};border:1px solid {{border}};border-left:4px solid {{danger}};border-radius:6px}
-- QWidget[nexRole="kpiTile"][nexTone="info"]{background-color:{{surface}};border:1px solid {{border}};border-left:4px solid {{info}};border-radius:6px}
-- QWidget[nexRole="kpiTile"][nexTone="success"]{background-color:{{surface}};border:1px solid {{border}};border-left:4px solid {{success}};border-radius:6px}
-- /* v86: the tile edge in the brand colour (Meat Day Report, Short value) */
-- QWidget[nexRole="kpiTile"][nexTone="primary"]{background-color:{{surface}};border:1px solid {{border}};border-left:4px solid {{primary}};border-radius:6px}
-- /* v87: a field with a wrong value, in red */
-- QLineEdit[nexTone="error"],QLineEdit[nexTone="error"]:focus,QComboBox[nexTone="error"]{border:2px solid {{danger}}}
-- /* v87: the login window has no title bar: a thin edge. Must stand after the other QWidget#LoginWindow rules */
-- QWidget#LoginWindow QFrame#frameSignIn{border:1px solid {{border}};border-right:none}
-- QWidget#LoginWindow QFrame#framePanelHost{border:1px solid {{border}};border-left:none}

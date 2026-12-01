import { initFetchInterceptor } from "~/mod/features/utils";

// Инициализация мода utils для перехвата запросов к yandex api
initFetchInterceptor();

// Инициализация мода на разблокировку плюса
import "./features/plus-unlocker";

// Инициализация интерфейса мода
import "./features/ui/index";

// Инициализация мода на изменение шрифта
import "./features/font-changer";

// Инициализация мода на режим разработчика
import "./features/devtools";

// Инициализация мода авто-выбора качества
import "./features/auto-best-quality";

// Инициализация renderer части мода discordRPC
import "./features/discord-RPC/discordRPC";

// Инициализация settings
import "./features/settings";

// Инициализация пользовательских текстов песен
import "./features/custom-lyrics/custom-lyrics";

// Инициализация личной статистики
import "./features/stats/stats";

// Инициализация кастомизации интерфейса
import "./features/customization/customization";

// Инициализация системы плагинов
import "./features/plugins/plugins";

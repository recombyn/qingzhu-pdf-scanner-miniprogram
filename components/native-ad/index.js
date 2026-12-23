const config = require('../../utils/core/config');

Component({
    properties: {
        spacing: {
            type: Number,
            value: 18,
        },
    },
    data: {
        unitId: config.BANNER_AD_UNIT_ID,
    },
});
